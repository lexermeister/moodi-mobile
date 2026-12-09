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

test('new sessions offer AM/PM, 12 hours, and half-hour minute choices in order', () => {
  const markup = renderFields(null);
  assert.deepEqual(Array.from(markup.matchAll(/<select\b[^>]*\baria-label="([^"]+)"/g), ([, label]) => label),
    ['AM/PM', 'Hour', 'Minute']);

  for (const [label, choices] of [
    ['AM/PM', ['AM', 'PM']],
    ['Hour', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']],
    ['Minute', ['00', '30']],
  ]) {
    const options = optionsFor(markup, label);
    assert.deepEqual(options.map(option => option.value), ['', ...choices]);
    assert.deepEqual(options.filter(option => option.selected).map(option => option.value), ['']);
  }
});

test('editing noon and midnight selects the correct period and 12-hour clock value', () => {
  for (const [time, period, minute] of [['12:00', 'PM', '00'], ['00:30', 'AM', '30']]) {
    const markup = renderFields(time);
    assert.deepEqual(optionsFor(markup, 'AM/PM').filter(option => option.selected).map(option => option.value), [period]);
    assert.deepEqual(optionsFor(markup, 'Hour').filter(option => option.selected).map(option => option.value), ['12']);
    assert.deepEqual(optionsFor(markup, 'Minute').filter(option => option.selected).map(option => option.value), [minute]);
  }
});

test('editing an existing appointment keeps its exact minute available', () => {
  const markup = renderFields('14:07');
  const options = optionsFor(markup, 'Minute');
  assert.deepEqual(options.map(option => option.value), ['', '00', '07', '30']);
  assert.deepEqual(options.filter(option => option.selected).map(option => option.value), ['07']);
});

test('the activity date field does not include time selectors', () => {
  const markup = renderFields(null, true);
  assert.match(markup, /<input\b[^>]*\btype="date"/);
  assert.doesNotMatch(markup, /<select\b/);
});
