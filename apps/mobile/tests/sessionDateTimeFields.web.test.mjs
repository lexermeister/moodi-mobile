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

function renderTimeField(time) {
  const markup = renderToStaticMarkup(createElement(SessionDateTimeFields, {
    schedule: { date: '2026-12-26', time }, onChange() {}, disabled: false,
  }));
  const [input] = markup.match(/<input\b[^>]*>/g) ?? [];
  assert.ok(input, 'Expected a time input');
  return input;
}

test('a date-only selection prompts the user to set a time with an empty field', () => {
  const input = renderTimeField(null);
  assert.match(input, /\bplaceholder="Set time"/);
  assert.match(input, /\bvalue=""/);
});

test('editing a scheduled session displays its saved time as the field value', () => {
  assert.match(renderTimeField('14:30'), /\bvalue="14:30"/);
});
