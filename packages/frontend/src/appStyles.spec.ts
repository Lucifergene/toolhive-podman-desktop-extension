import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const fromWorkspace = resolve(process.cwd(), 'packages/frontend/src/app.css');
const fromFrontend = resolve(process.cwd(), 'src/app.css');
const cssPath = existsSync(fromWorkspace) ? fromWorkspace : fromFrontend;
const css = readFileSync(cssPath, 'utf8');

function cssHexVariable(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css);
  if (!match) throw new Error(`Missing six-digit CSS color variable --${name}`);
  return match[1].toLowerCase();
}

function warningTextWeight(): number {
  const match =
    /--thv-warning-text:\s*color-mix\(in srgb,\s*var\(--thv-warning\)\s+(\d+(?:\.\d+)?)%,\s*var\(--pd-default-text,\s*#[0-9a-f]{3}(?:[0-9a-f]{3})?\)\s*\)\s*;/i.exec(
      css,
    );
  if (!match) throw new Error('Expected warning text to mix the warning tone with the host foreground');
  return Number(match[1]) / 100;
}

function channels(color: string): number[] {
  return [1, 3, 5].map(index => Number.parseInt(color.slice(index, index + 2), 16));
}

function mix(first: string, second: string, firstWeight: number): number[] {
  const firstChannels = channels(first);
  const secondChannels = channels(second);
  return firstChannels.map((channel, index) => channel * firstWeight + secondChannels[index] * (1 - firstWeight));
}

function relativeLuminance(rgb: number[]): number {
  const [red, green, blue] = rgb.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: number[], background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(channels(background));
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

test('warning text meets normal-text contrast on representative light and dark host surfaces', () => {
  const warning = cssHexVariable('thv-warning');
  const weight = warningTextWeight();
  const lightRatio = contrastRatio(mix(warning, '#222222', weight), '#f4f4f4');
  const darkRatio = contrastRatio(mix(warning, '#f4f4f4', weight), '#252525');

  expect(lightRatio, `Light host warning contrast was ${lightRatio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
  expect(darkRatio, `Dark host warning contrast was ${darkRatio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
});
