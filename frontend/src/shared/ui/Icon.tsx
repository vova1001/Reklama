import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const directory = join(process.cwd(), 'src/icons');
const shapes = new Map(
  readdirSync(directory)
    .filter((file) => file.endsWith('.svg'))
    .map((file) => {
      const svg = readFileSync(join(directory, file), 'utf8');
      return [file.slice(0, -4), svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.indexOf('</svg>'))];
    }),
);

export default function Icon({
  name,
  size = 24,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const shape = shapes.get(name);
  if (!shape) throw new Error('Нет иконки ' + name);
  return (
    <svg
      className={('ic ' + className).trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: shape }}
    />
  );
}
export const hasIcon = (name: string) => shapes.has(name);
