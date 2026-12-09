import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Use the app's web component with the same alias, extension, and JSX resolution as Metro.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('.web.tsx')) {
      if (specifier === '@/ui/theme') return next(new URL('../src/ui/theme.ts', import.meta.url).href, context);
      if (specifier.startsWith('./')) {
        const extension = specifier.endsWith('.web') ? '.tsx' : '.ts';
        return next(new URL(specifier + extension, context.parentURL).href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.web.tsx')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: url,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});
const { SessionDateTimeFields } = await import('../src/features/journey/SessionDateTimeFields.web.tsx');
hooks.deregister();

function renderFields(time, dateOnly = false) {
  return renderToStaticMarkup(createElement(SessionDateTimeFields, {
    schedule: { date: '2026-12-26', time }, onChange() {}, disabled: false, dateOnly,
  }));
}

function optionsFor(markup, label) {
  const select = markup.match(/<select\b[^>]*>.*?<\/select>/g)
    ?.find(field => field.includes(`aria-label="${label}"`));
  assert.ok(select, `Expected the ${label} selector`);
  return Array.from(select.matchAll(/<option\b([^>]*)>/g), ([, attributes]) => ({
    value: attributes.match(/\bvalue="([^"]*)"/)?.[1],
    selected: attributes.includes('selected=""'),
  }));
}

test('a date-only draft starts with two empty selections and offers every hour and minute', () => {
  const markup = renderFields(null);

  for (const [label, count] of [['Hour', 24], ['Minute', 60]]) {
    const options = optionsFor(markup, label);
    assert.deepEqual(options.filter(option => option.selected).map(option => option.value), ['']);
    assert.deepEqual(options.map(option => option.value),
      ['', ...Array.from({ length: count }, (_, value) => String(value).padStart(2, '0'))]);
  }
});

test('editing a scheduled session selects its saved hour and exact minute', () => {
  const markup = renderFields('00:07');
  assert.deepEqual(optionsFor(markup, 'Hour').filter(option => option.selected).map(option => option.value), ['00']);
  assert.deepEqual(optionsFor(markup, 'Minute').filter(option => option.selected).map(option => option.value), ['07']);
});

test('the activity date field does not include time selectors', () => {
  const markup = renderFields(null, true);
  assert.match(markup, /<input\b[^>]*\btype="date"/);
  assert.doesNotMatch(markup, /<select\b/);
});
