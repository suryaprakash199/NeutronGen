<?php
declare(strict_types=1);

namespace App\Core;

/**
 * Rule string per field, e.g. 'required|string|max:120', 'email', 'in:Low,High', 'date', 'int', 'num' (decimal >= 0).
 * Throws HttpException(422) with field errors on failure. Returns only the validated fields.
 */
final class Validator
{
    public static function validate(array $data, array $rules, bool $partial = false): array
    {
        $errors = [];
        $clean = [];
        foreach ($rules as $field => $ruleStr) {
            $list = explode('|', $ruleStr);
            $present = array_key_exists($field, $data);
            $value = $present ? $data[$field] : null;
            if (is_string($value)) {
                $value = trim($value);
            }
            $empty = $value === null || $value === '';

            if (in_array('required', $list, true) && $empty && (!$partial || $present)) {
                $errors[$field] = self::label($field) . ' is required';
                continue;
            }
            if (!$present && $partial) {
                continue;
            }
            if ($empty) {
                if ($present || !$partial) {
                    $clean[$field] = null;
                }
                continue;
            }
            foreach ($list as $rule) {
                [$name, $arg] = array_pad(explode(':', $rule, 2), 2, null);
                $err = match ($name) {
                    'string'  => is_scalar($value) ? null : 'must be text',
                    'max'     => mb_strlen((string) $value) > (int) $arg ? "must be at most $arg characters" : null,
                    'email'   => filter_var($value, FILTER_VALIDATE_EMAIL) ? null : 'must be a valid email address',
                    'phone'   => preg_match('/^\+?[0-9\s\-()]{7,20}$/', (string) $value) ? null : 'must be a valid phone number',
                    'int'     => filter_var($value, FILTER_VALIDATE_INT) !== false ? null : 'must be a whole number',
                    'num'     => is_numeric($value) && (float) $value >= 0 ? null : 'must be a number (0 or more)',
                    'between' => (function () use ($value, $arg) {
                        [$lo, $hi] = explode(',', $arg);
                        return ($value < $lo || $value > $hi) ? "must be between $lo and $hi" : null;
                    })(),
                    'in'      => in_array($value, explode(',', $arg), true) ? null : 'must be one of: ' . str_replace(',', ', ', $arg),
                    'date'    => strtotime((string) $value) !== false ? null : 'must be a valid date',
                    'bool'    => null,
                    default   => null,
                };
                if ($err) {
                    $errors[$field] = self::label($field) . ' ' . $err;
                    break;
                }
            }
            if (!isset($errors[$field])) {
                if (in_array('int', $list, true)) {
                    $value = (int) $value;
                } elseif (in_array('num', $list, true)) {
                    $value = round((float) $value, 2);
                } elseif (in_array('bool', $list, true)) {
                    $value = filter_var($value, FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
                } elseif (in_array('date', $list, true)) {
                    $value = date(in_array('dateonly', $list, true) ? 'Y-m-d' : 'Y-m-d H:i:s', strtotime((string) $value));
                }
                $clean[$field] = $value;
            }
        }
        if ($errors) {
            throw new HttpException(422, 'Please correct the highlighted fields', $errors);
        }
        return $clean;
    }

    private static function label(string $field): string
    {
        return ucfirst(str_replace('_', ' ', preg_replace('/_id$/', '', $field)));
    }
}
