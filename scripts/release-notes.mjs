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

/** De los mensajes de los commits (Conventional Commits) a Markdown. Las líneas «- …» del cuerpo son los detalles, y pueden seguir en la siguiente. */
export function whatsNew(messages) {
  const changes = messages.flatMap((message) => {
    const [subject, ...body] = message.trim().split('\n'), details = [];
    for (const line of body) {
      if (line.startsWith('- ')) details.push(line.slice(2).trim());
      else if (/^ +\S/.test(line) && details.length) details.push(`${details.pop()} ${line.trim()}`);
    }
    const [, type, scope, text] = /^(\w+)(?:\(([\w-]+)\))?!?: (.+)$/.exec(subject) ?? [];
    const title = scope && !NAMELESS.has(scope) ? `- **${capital(scope)}:** ${plain(text ?? '')}` : `- ${plain(capital(text ?? ' '))}`;
    return type in GROUPS ? [{ type, line: [title, ...details.map((detail) => `  - ${plain(capital(detail))}`)].join('\n') }] : [];
  });
  const parts = Object.entries(GROUPS).flatMap(([type, title]) => {
    const lines = changes.filter((change) => change.type === type).map(({ line }) => line);
    return lines.length ? [`### ${title}\n\n${lines.join('\n')}`] : [];
  });
  return parts.join('\n\n') || 'Internal changes only: the app works the same.';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (split, ...args) => execFileSync('git', args, { encoding: 'utf8' }).split(split).filter((each) => each.trim());
  const [last] = git('\n', 'tag', '--merged', 'HEAD', '--sort=-version:refname', '--list', 'v*');
  console.log(whatsNew(git('\0', 'log', '--no-merges', '--format=%B%x00', last ? `${last}..HEAD` : 'HEAD')));
}
