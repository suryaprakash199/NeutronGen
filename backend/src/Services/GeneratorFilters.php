<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\{Database, HttpException};

/**
 * A generator's filter list: several filters per generator, each with a type (and position, e.g. Primary),
 * a main part number, interchangeable equivalent numbers and a quantity.
 */
final class GeneratorFilters
{
    public const TYPES = ['Air', 'Oil', 'Bypass oil', 'Fuel', 'Fuel/water separator', 'Coolant', 'Crankcase breather', 'Other'];
    private const MAX_ROWS = 40;
    private const MAX_EQUIVALENTS = 12;

    /** "Air filter (Primary)", "Hydraulic filter" … */
    public static function label(array $f): string
    {
        $name = $f['filter_type'] === 'Other' ? (trim((string) $f['other_name']) ?: 'Other') : $f['filter_type'];
        if (!preg_match('/filter|separator|breather/i', $name)) {
            $name .= ' filter';
        }
        return $name . (!empty($f['position']) ? ' (' . $f['position'] . ')' : '');
    }

    /** Attach `filters` (list) and `filters_summary` ("Air ×4 · Oil ×6") to each generator row. */
    public static function attach(array &$generators, string $idKey = 'generator_id'): void
    {
        $ids = array_values(array_unique(array_filter(array_map(fn($g) => (int) ($g[$idKey] ?? 0), $generators))));
        $by = [];
        if ($ids) {
            foreach (Database::all('SELECT * FROM generator_filters WHERE generator_id IN (' . implode(',', $ids) . ') ORDER BY generator_id, sort_order, filter_id') as $f) {
                $by[(int) $f['generator_id']][] = self::shape($f);
            }
        }
        foreach ($generators as &$g) {
            $list = $by[(int) ($g[$idKey] ?? 0)] ?? [];
            $g['filters'] = $list;
            $g['filters_summary'] = self::summary($list);
        }
        unset($g);
    }

    /** @return array<int, array> filters of one generator */
    public static function of(int $generatorId): array
    {
        return array_map([self::class, 'shape'],
            Database::all('SELECT * FROM generator_filters WHERE generator_id = ? ORDER BY sort_order, filter_id', [$generatorId]));
    }

    /** "Air ×4 · Oil ×6 · Fuel ×2" (quantities of the same type added up) */
    public static function summary(array $list): string
    {
        $tot = [];
        foreach ($list as $f) {
            $k = $f['filter_type'] === 'Other' ? ($f['other_name'] ?: 'Other') : $f['filter_type'];
            $tot[$k] = ($tot[$k] ?? 0) + (int) $f['quantity'];
        }
        return implode(' · ', array_map(fn($k, $n) => "$k ×$n", array_keys($tot), $tot));
    }

    /** One line per filter for exports: "Oil filter LF9009 (= B7577, P553000) ×6" */
    public static function text(array $list, string $sep = '; '): string
    {
        return implode($sep, array_map(fn($f) => self::label($f) . ' ' . $f['part_no']
            . ($f['equivalents'] ? ' (= ' . implode(', ', $f['equivalents']) . ')' : '') . ' ×' . $f['quantity'], $list));
    }

    /**
     * Validate the posted list. Throws 422 with errors keyed "filters.N.field".
     * @return array<int, array> clean rows
     */
    public static function validate(mixed $input): array
    {
        if ($input === null || $input === '') {
            return [];
        }
        if (!is_array($input)) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['filters' => 'Filters must be a list']);
        }
        if (count($input) > self::MAX_ROWS) {
            throw new HttpException(422, 'Please correct the highlighted fields', ['filters' => 'At most ' . self::MAX_ROWS . ' filters']);
        }
        $rows = [];
        $errors = [];
        foreach (array_values($input) as $i => $f) {
            $f = is_array($f) ? $f : [];
            $type = (string) ($f['filter_type'] ?? '');
            $part = strtoupper(trim((string) ($f['part_no'] ?? '')));
            $other = trim((string) ($f['other_name'] ?? ''));
            $pos = trim((string) ($f['position'] ?? ''));
            $qty = $f['quantity'] ?? 1;
            $eq = $f['equivalents'] ?? [];
            if (is_string($eq)) {
                $eq = preg_split('/[,;\n]+/', $eq) ?: [];
            }
            $eq = array_values(array_unique(array_filter(array_map(fn($x) => strtoupper(trim((string) $x)), (array) $eq),
                fn($x) => $x !== '' && strcasecmp($x, $part) !== 0)));
            if ($type === '' && $part === '' && !$eq) {
                continue;  // an empty row left in the form
            }
            if (!in_array($type, self::TYPES, true)) {
                $errors["filters.$i.filter_type"] = 'Choose the filter type';
            }
            if ($type === 'Other' && $other === '') {
                $errors["filters.$i.other_name"] = 'Name the filter';
            }
            if ($part === '') {
                $errors["filters.$i.part_no"] = 'Part number is required';
            } elseif (mb_strlen($part) > 60) {
                $errors["filters.$i.part_no"] = 'At most 60 characters';
            }
            if (!is_numeric($qty) || (int) $qty < 1 || (int) $qty > 999 || (float) $qty != (int) $qty) {
                $errors["filters.$i.quantity"] = 'Enter a whole number from 1';
            }
            if (count($eq) > self::MAX_EQUIVALENTS || array_filter($eq, fn($x) => mb_strlen($x) > 60)) {
                $errors["filters.$i.equivalents"] = 'Up to ' . self::MAX_EQUIVALENTS . ' numbers of at most 60 characters';
            }
            $rows[] = [
                'filter_type' => $type, 'other_name' => $type === 'Other' ? mb_substr($other, 0, 60) : null,
                'position' => $pos !== '' ? mb_substr($pos, 0, 40) : null, 'part_no' => $part,
                'equivalents' => $eq ? mb_substr(implode(', ', $eq), 0, 400) : null, 'quantity' => (int) $qty,
            ];
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the highlighted filters', $errors);
        }
        return $rows;
    }

    /** Replace a generator's filter list. */
    public static function save(int $generatorId, array $rows): void
    {
        Database::exec('DELETE FROM generator_filters WHERE generator_id = ?', [$generatorId]);
        foreach ($rows as $i => $r) {
            Database::insert('generator_filters', $r + ['generator_id' => $generatorId, 'sort_order' => $i + 1]);
        }
    }

    private static function shape(array $f): array
    {
        return [
            'filter_id' => (int) $f['filter_id'], 'filter_type' => $f['filter_type'], 'other_name' => $f['other_name'],
            'position' => $f['position'], 'part_no' => $f['part_no'], 'quantity' => (int) $f['quantity'],
            'equivalents' => $f['equivalents'] ? array_values(array_filter(array_map('trim', explode(',', $f['equivalents'])))) : [],
            'label' => self::label($f),
        ];
    }
}
