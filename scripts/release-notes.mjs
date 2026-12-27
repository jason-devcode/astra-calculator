/**
 * Las novedades de la próxima versión, sacadas de los commits desde la última publicada.
 *
 *   node scripts/release-notes.mjs    las escribe por pantalla; necesita la historia y las etiquetas
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Lo que nota quien usa la app. Lo demás (documentación, tests, compilación) no sale. */
const GROUPS = { feat: "What's new", fix: 'Fixed', perf: 'Faster' };
/** Partes de la app sin nombre para quien la usa. */
const NAMELESS = new Set(['ui', 'core', 'shell']);

const capital = (text) => text[0].toUpperCase() + text.slice(1);
/** Que GitHub no lo tome por HTML ni avise a nadie. */
const plain = (text) => text.replaceAll('<', '&lt;').replaceAll('@', '&#64;');

/** De los asuntos de los commits (Conventional Commits) a Markdown. */
export function whatsNew(subjects) {
  const changes = subjects.flatMap((subject) => {
    const [, type, scope, text] = /^(\w+)(?:\(([\w-]+)\))?!?: (.+)$/.exec(subject) ?? [];
    return type in GROUPS ? [{ type, line: scope && !NAMELESS.has(scope) ? `- **${capital(scope)}:** ${plain(text)}` : `- ${plain(capital(text))}` }] : [];
  });
  const parts = Object.entries(GROUPS).flatMap(([type, title]) => {
    const lines = changes.filter((change) => change.type === type).map(({ line }) => line);
    return lines.length ? [`### ${title}\n\n${lines.join('\n')}`] : [];
  });
  return parts.join('\n\n') || 'Internal changes only: the app works the same.';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const [last] = git('tag', '--merged', 'HEAD', '--sort=-version:refname', '--list', 'v*');
  console.log(whatsNew(git('log', '--no-merges', '--format=%s', last ? `${last}..HEAD` : 'HEAD')));
}
