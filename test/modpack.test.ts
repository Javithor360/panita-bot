import './support';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modpackView } from '../src/commands/minecraft/modpack';

const urlsOf = (view: ReturnType<typeof modpackView>) => view.components[0].toJSON().components.map(button => ('url' in button ? button.url : null));

test('the modpack answer links Panita Client and, when it is set, the latest .mrpack', () => {
  assert.equal(urlsOf(modpackView('https://example.com/latest.mrpack')).length, 2);
  assert.equal(urlsOf(modpackView('https://example.com/latest.mrpack'))[1], 'https://example.com/latest.mrpack');
  assert.equal(urlsOf(modpackView(undefined)).length, 1);
});
