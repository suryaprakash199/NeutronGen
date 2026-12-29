<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\{Database, HttpException, Request, Response, Validator};

final class CustomerController
{
    public const TYPES = ['Private', 'Company'];

    public const RULES = [
        'customer_type' => 'required|in:Private,Company',
        'customer_name' => 'string|max:120',
        'company_name'  => 'string|max:150',
        'kra_pin'       => 'required|string|max:20',
        'phone_number'  => 'required|phone|max:30',
        'email'         => 'email|max:150',
        'location'      => 'string|max:120',
        'address'       => 'string|max:255',
        'payment_contact_name'  => 'string|max:120',
        'payment_contact_phone' => 'phone|max:30',
        'payment_location'      => 'string|max:255',
    ];

    /** KRA PIN: one letter, 9 digits, one letter (e.g. A123456789Z). */
    public const KRA_PIN = '/^[A-Z][0-9]{9}[A-Z]$/';

    /** GET /api/customers?search=&page=&page_size= */
    public function index(Request $req): void
    {
        $where = '';
        $params = [];
        if ($s = $req->query('search')) {
            $where = 'WHERE c.customer_name LIKE :s1 OR c.phone_number LIKE :s2 OR c.company_name LIKE :s3 OR c.email LIKE :s4 OR c.kra_pin LIKE :s5';
            $params = ['s1' => "%$s%", 's2' => self::phoneLike($s), 's3' => "%$s%", 's4' => "%$s%", 's5' => '%' . strtoupper(preg_replace('/\s+/', '', $s)) . '%'];
        }
        $page = max(1, (int) $req->query('page', 1));
        $size = min(100, max(5, (int) $req->query('page_size', 20)));
        $total = (int) Database::scalar("SELECT COUNT(*) FROM customers c $where", $params);
        $rows = Database::all(
            "SELECT c.*,
                    (SELECT COUNT(*) FROM enquiries e WHERE e.customer_id = c.customer_id) AS enquiry_count,
                    (SELECT MAX(e.call_datetime) FROM enquiries e WHERE e.customer_id = c.customer_id) AS last_enquiry_at
               FROM customers c $where
              ORDER BY c.created_at DESC
              LIMIT $size OFFSET " . (($page - 1) * $size),
            $params
        );
        Response::json(['data' => $rows, 'total' => $total, 'page' => $page, 'page_size' => $size]);
    }

    /** GET /api/customers/lookup?phone=  -> existing customer or null (used during an incoming call) */
    public function lookup(Request $req): void
    {
        Response::json(self::findByPhone((string) $req->query('phone', '')));
    }

    /** GET /api/customers/{id}  -> customer + enquiry history */
    public function show(Request $req): void
    {
        $c = $this->find($req->param('id'));
        $c['enquiries'] = Database::all(
            'SELECT e.enquiry_id, e.enquiry_code, e.call_datetime, e.category, e.reason_for_call, e.priority, e.status,
                    e.expected_completion_date, e.actual_completion_date, emp.full_name AS assigned_employee
               FROM enquiries e LEFT JOIN employees emp ON emp.employee_id = e.assigned_employee_id
              WHERE e.customer_id = ? ORDER BY e.call_datetime DESC',
            [$c['customer_id']]
        );
        $c['generators'] = Database::all(
            'SELECT g.*, s.site_name FROM customer_generators g LEFT JOIN customer_sites s ON s.site_id = g.site_id
              WHERE g.customer_id = ? ORDER BY s.site_name, g.generator_name', [$c['customer_id']]);
        \App\Services\GeneratorFilters::attach($c['generators']);
        $c['sites'] = Database::all(
            'SELECT s.*, (SELECT COUNT(*) FROM customer_generators g WHERE g.site_id = s.site_id) AS generator_count
               FROM customer_sites s WHERE s.customer_id = ? ORDER BY s.site_name', [$c['customer_id']]);
        foreach ($c['sites'] as &$site) {
            $site['generators'] = array_values(array_filter($c['generators'], fn($g) => (int) $g['site_id'] === (int) $site['site_id']));
        }
        unset($site);
        Response::json($c);
    }

    /** POST /api/customers */
    public function store(Request $req): void
    {
        $data = self::validated($req->all());
        if ($existing = self::findByPhone($data['phone_number'])) {
            Response::json([
                'message'  => 'A customer with this phone number already exists',
                'errors'   => ['phone_number' => 'Phone number already registered to ' . $existing['customer_name']],
                'existing' => $existing,
            ], 409);
        }
        $data['created_by'] = $req->userId();
        $id = Database::insert('customers', $data);
        Response::created($this->find($id));
    }

    /** DELETE /api/customers/{id}  (Super Admin; only when nothing is linked to the customer) */
    public function destroy(Request $req): void
    {
        $c = $this->find($req->param('id'));
        $links = [
            'enquiries'  => (int) Database::scalar('SELECT COUNT(*) FROM enquiries WHERE customer_id = ?', [$c['customer_id']]),
            'generators' => (int) Database::scalar('SELECT COUNT(*) FROM customer_generators WHERE customer_id = ?', [$c['customer_id']]),
            'job cards'  => (int) Database::scalar('SELECT COUNT(*) FROM job_cards WHERE customer_id = ?', [$c['customer_id']]),
        ];
        $used = array_filter($links);
        if ($used) {
            $list = implode(', ', array_map(fn($k, $n) => "$n $k", array_keys($used), $used));
            throw new HttpException(409, "This customer has $list and can't be deleted. Delete those first");
        }
        Database::exec('DELETE FROM customer_sites WHERE customer_id = ?', [$c['customer_id']]);
        Database::exec('DELETE FROM customers WHERE customer_id = ?', [$c['customer_id']]);
        Response::message("Customer \"{$c['customer_name']}\" deleted");
    }

    /** PUT /api/customers/{id} */
    public function update(Request $req): void
    {
        $id = $req->param('id');
        $old = $this->find($id);
        $req->requireOwner('customers', $old['created_by']);
        $data = self::validated($req->all());
        $other = self::findByPhone($data['phone_number']);
        if ($other && (int) $other['customer_id'] !== $id) {
            throw new HttpException(409, 'Another customer already uses this phone number', ['phone_number' => 'Phone number already registered']);
        }
        Database::update('customers', $data, 'customer_id', $id);
        Response::json($this->find($id));
    }

    public static function validated(array $input): array
    {
        $input['customer_type'] = ($input['customer_type'] ?? '') ?: 'Private';
        $data = Validator::validate($input, self::RULES);
        $errors = [];

        // Private: "Name of client" is required. Company: "Company name" is required;
        // the contact person is optional and falls back to the company name.
        $name = trim((string) ($data['customer_name'] ?? ''));
        $company = trim((string) ($data['company_name'] ?? ''));
        if ($data['customer_type'] === 'Company') {
            if ($company === '') {
                $errors['company_name'] = 'Company name is required';
            }
            $data['customer_name'] = $name !== '' ? $name : $company;
        } else {
            if ($name === '') {
                $errors['customer_name'] = 'Name of client is required';
            }
            $data['company_name'] = null;
        }

        $pin = strtoupper(preg_replace('/\s+/', '', (string) ($data['kra_pin'] ?? '')));
        if (!preg_match(self::KRA_PIN, $pin)) {
            $errors['kra_pin'] = 'Enter a valid KRA PIN: 1 letter, 9 digits, 1 letter (e.g. A123456789Z)';
        }
        $data['kra_pin'] = $pin;

        if ($errors) {
            throw new HttpException(422, 'Please correct the highlighted fields', $errors);
        }
        $data['phone_number'] = self::normalisePhone((string) $data['phone_number']);
        if (!empty($data['payment_contact_phone'])) {
            $data['payment_contact_phone'] = self::normalisePhone((string) $data['payment_contact_phone']);
        }
        return $data;
    }

    /** Store phones in one format so look-ups and duplicate checks are reliable. */
    public static function normalisePhone(string $phone): string
    {
        $phone = trim($phone);
        $plus = str_starts_with($phone, '+') ? '+' : '';
        return $plus . preg_replace('/\D+/', '', $phone);
    }

    /** Last 9 digits: treats 0712 345 601, +254712345601 and 254712345601 as the same number. */
    public static function phoneTail(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone);
        return strlen($digits) > 9 ? substr($digits, -9) : $digits;
    }

    /** LIKE pattern for phone search; never matches when the search has no digits. */
    public static function phoneLike(string $search): string
    {
        $tail = self::phoneTail($search);
        return $tail === '' ? '__no_phone_match__' : '%' . $tail . '%';
    }

    /** Existing customer with the same phone number (any local/international format), or null. */
    public static function findByPhone(string $phone): ?array
    {
        $tail = self::phoneTail($phone);
        if (strlen($tail) < 7) {
            return null;
        }
        return Database::one(
            'SELECT * FROM customers WHERE phone_number = ? OR phone_number LIKE ? ORDER BY customer_id LIMIT 1',
            [self::normalisePhone($phone), '%' . $tail]
        );
    }

    private function find(int $id): array
    {
        return Database::one('SELECT * FROM customers WHERE customer_id = ?', [$id]) ?? throw HttpException::notFound('Customer');
    }
}
