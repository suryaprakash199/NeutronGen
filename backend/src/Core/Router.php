<?php
declare(strict_types=1);

namespace App\Core;

/**
 * Tiny router. Routes look like: GET /api/enquiries/{id}
 * Options: ['auth' => true|false, 'roles' => ['Super Admin','Admin','Manager']]
 */
final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, array $handler, array $options = []): void
    {
        $regex = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>\d+)', $pattern) . '$#';
        $this->routes[] = [$method, $regex, $handler, $options + ['auth' => true]];
    }

    public function get(string $p, array $h, array $o = []): void    { $this->add('GET', $p, $h, $o); }
    public function post(string $p, array $h, array $o = []): void   { $this->add('POST', $p, $h, $o); }
    public function put(string $p, array $h, array $o = []): void    { $this->add('PUT', $p, $h, $o); }
    public function patch(string $p, array $h, array $o = []): void  { $this->add('PATCH', $p, $h, $o); }
    public function delete(string $p, array $h, array $o = []): void { $this->add('DELETE', $p, $h, $o); }

    public function dispatch(Request $req): void
    {
        $pathMatched = false;
        foreach ($this->routes as [$method, $regex, $handler, $options]) {
            if (!preg_match($regex, $req->path, $m)) {
                continue;
            }
            $pathMatched = true;
            if ($method !== $req->method) {
                continue;
            }
            $req->params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);

            if ($options['auth']) {
                $req->user = Auth::authenticate($req);
                if (!empty($options['roles']) && !in_array($req->user['role'], $options['roles'], true)) {
                    throw new HttpException(403, 'You do not have permission to perform this action');
                }
            }
            [$class, $action] = $handler;
            (new $class())->$action($req);
            return;
        }
        throw new HttpException($pathMatched ? 405 : 404, $pathMatched ? 'Method not allowed' : 'Endpoint not found');
    }
}
