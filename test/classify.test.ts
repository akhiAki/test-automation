import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, isDependencyFile, isTestFile, mapImpact, relatedTests, stemOf } from '../src/lib/classify.ts';
import type { ChangedFile } from '../src/lib/classify.ts';

test('classifies files by path and extension', () => {
  assert.equal(classify('src/components/Cart.tsx'), 'source');
  assert.equal(classify('src/components/Cart.spec.tsx'), 'test');
  assert.equal(classify('e2e/checkout.ts'), 'test');
  assert.equal(classify('tests/api/test_orders.py'), 'test');
  assert.equal(classify('orders/migrations/0002_add_field.py'), 'migration');
  assert.equal(classify('yarn.lock'), 'dependency');
  assert.equal(classify('requirements-dev.txt'), 'dependency');
  assert.equal(classify('docs/guide.md'), 'docs');
  assert.equal(classify('src/app.scss'), 'style');
  assert.equal(classify('tsconfig.json'), 'config');
  assert.equal(classify('public/logo.png'), 'other');
});

test('recognizes test and dependency files', () => {
  assert.ok(isTestFile('pkg/test_models.py'));
  assert.ok(isTestFile('src/a.test.ts'));
  assert.ok(!isTestFile('src/models.py'));
  assert.ok(isDependencyFile('backend/requirements.txt'));
  assert.ok(!isDependencyFile('src/requirements.ts'));
});

test('stems ignore case, separators and test markers', () => {
  assert.equal(stemOf('src/Cart-Page.tsx'), 'cartpage');
  assert.equal(stemOf('e2e/cart.spec.ts'), 'cart');
  assert.equal(stemOf('tests/test_cart.py'), 'cart');
  assert.equal(stemOf('tests/cart_test.py'), 'cart');
});

test('finds related tests by file name', () => {
  const tests = ['e2e/cart.spec.ts', 'e2e/orders.spec.ts', 'tests/test_cart.py'];
  assert.deepEqual(relatedTests('src/components/Cart.tsx', tests), ['e2e/cart.spec.ts', 'tests/test_cart.py']);
  assert.deepEqual(relatedTests('src/components/Missing.tsx', tests), []);
});

test('matches generic file names through the folder name', () => {
  assert.deepEqual(relatedTests('src/components/Cart/index.tsx', ['e2e/cart.spec.ts', 'e2e/user.spec.ts']), ['e2e/cart.spec.ts']);
  const tests = ['orders/tests/test_views.py', 'billing/tests/test_views.py', 'orders/tests/test_models.py'];
  assert.deepEqual(relatedTests('orders/views.py', tests), ['orders/tests/test_views.py']);
});

test('maps impact and reports gaps', () => {
  const file = (path: string, status: string): ChangedFile => ({ path, status, category: classify(path), added: 1, deleted: 0 });
  const files = [
    file('src/Cart.ts', 'A'),
    file('src/Order.ts', 'M'),
    file('src/Invoice.ts', 'M'),
    file('src/Legacy.ts', 'D'),
    file('e2e/order.spec.ts', 'M'),
  ];
  const tests = ['e2e/order.spec.ts', 'e2e/invoice.spec.ts'];
  const { impact, gaps } = mapImpact(files, tests);

  assert.deepEqual(gaps.newWithoutTests, ['src/Cart.ts']);
  assert.deepEqual(gaps.changedTestsNotUpdated, ['src/Invoice.ts']);
  assert.deepEqual(gaps.changedNoTests, []);
  assert.deepEqual(gaps.removedSources, ['src/Legacy.ts']);
  assert.equal(impact.find((i) => i.source === 'src/Order.ts')?.relatedTestChanged, true);
});
