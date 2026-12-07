// Guia de flashcards para uma IA externa, só no prompt da aba Estudos (aiGuide.ts monta o prompt).
// Não vai para .noteplot/ai/: lá fica só o protocolo, e a IA nunca escreve na pasta fora do
// commands.json. Em inglês, como o protocolo; os cards saem no idioma do usuário.
//
// Os cards do exemplo são dados: o texto mostrado e o lote JSON saem do mesmo objeto, e os testes
// conferem que as fórmulas desenham e que as tags são lidas pelo app.

import { RATING_LABELS } from './model'
import type { NoteColor, NoteIcon } from './style'

export interface CardType {
  name: string
  perChapter: string
  icon: NoteIcon
  color: NoteColor
  /** Fixa, em qualquer idioma: o usuário filtra por ela e o card gerativo futuro a procura. */
  tag: string
}

export const CARD_TYPES: readonly CardType[] = [
  { name: 'Map', perChapter: '1', icon: 'mapa', color: 'azul', tag: 'mapa' },
  {
    name: 'Diagnostic',
    perChapter: '3 to 4',
    icon: 'pergunta',
    color: 'laranja',
    tag: 'diagnostico'
  },
  { name: 'Why', perChapter: '1 to 2', icon: 'ideia', color: 'roxo', tag: 'porque' },
  { name: 'Generative', perChapter: '1', icon: 'raio', color: 'verde', tag: 'gerativo' }
]

const RUBRIC = `All branches = ${RATING_LABELS[3]}; missed 1 = ${RATING_LABELS[2]}; missed 2 or more = ${RATING_LABELS[1]}.`

interface ExampleCard {
  type: CardType
  title: string
  text: string
}

const [MAP, DIAGNOSTIC, WHY, GENERATIVE] = CARD_TYPES as [CardType, CardType, CardType, CardType]

const EXAMPLE: readonly ExampleCard[] = [
  {
    type: MAP,
    title: String.raw`Chapter 11 map: given a series $\sum a_n$, which questions do I ask, and in what order?`,
    text: String.raw`1. Does $a_n$ fail to tend to 0? Then it diverges (divergence test).
2. Is it a geometric series or a p-series I recognize?
3. Factorials or exponentials? Ratio test.
4. Everything raised to the power $n$? Root test.
5. Does it look like a p-series? Comparison or limit comparison.
6. Do the signs alternate? Alternating series test.
7. $a_n = f(n)$ with $f$ positive, decreasing and integrable? Integral test.

${RUBRIC}

#mapa #cap11-series`
  },
  {
    type: DIAGNOSTIC,
    title: String.raw`Which test would you use first on $\sum \frac{n^2}{3^n}$, and why?`,
    text: String.raw`Ratio test: there is an exponential ($3^n$), and the ratio of consecutive terms cancels it.
Check: $\frac{a_{n+1}}{a_n} = \left(\frac{n+1}{n}\right)^2 \cdot \frac{1}{3} \to \frac{1}{3} < 1$, so the series converges.

#diagnostico #cap11-series`
  },
  {
    type: WHY,
    title: String.raw`Why does $\sum \frac{1}{n}$ diverge, if $\frac{1}{n} \to 0$?`,
    text: String.raw`Group the terms in blocks of 1, 2, 4, 8… terms: $1 + \frac{1}{2} + \left(\frac{1}{3} + \frac{1}{4}\right) + \left(\frac{1}{5} + \dots + \frac{1}{8}\right) + \dots$
Replace each term by the smallest one in its block: every block then adds up to exactly $\frac{1}{2}$, so the sum is at least $1 + \frac{1}{2} + \frac{1}{2} + \frac{1}{2} + \dots$, which grows without bound.
Key idea: terms going to 0 is necessary but not enough; they must go to 0 fast enough.

#porque #cap11-series`
  },
  {
    type: GENERATIVE,
    title: String.raw`Make up a power series $\sum c_n (x-a)^n$ unlike last time's, and find its radius and interval of convergence.`,
    text: String.raw`Method:

1. Apply the ratio test to $\left|\frac{c_{n+1}(x-a)^{n+1}}{c_n (x-a)^n}\right|$.
2. If the limit is $L|x-a|$, the condition $L|x-a| < 1$ gives the radius $R = \frac{1}{L}$.
3. Test both endpoints separately: there the series becomes a series of numbers.

Check yourself: did you test the endpoints? If $c_n$ grows like $n!$, $R$ must be $0$; if $c_n = \frac{1}{n!}$, $R$ must be $\infty$.
Reference: $\sum \frac{x^n}{n}$ has $R = 1$. At $x = 1$ it is the harmonic series (diverges) and at $x = -1$ the alternating harmonic series (converges), so the interval is $[-1, 1)$.

#gerativo #cap11-series`
  }
]

const DIAGNOSTIC_CARD = EXAMPLE[1]!

/** Um objeto por linha, no estilo dos exemplos do protocolo: `{ "op": "x", "id": "y" }`. */
function oneLine(value: Record<string, unknown>): string {
  const fields = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  return `{ ${fields.join(', ')} }`
}

function exampleCards(): string {
  return EXAMPLE.map(
    ({ type, title, text }) =>
      `### ${type.name} (\`${type.icon}\`, \`${type.color}\`)\n\nTitle: \`${title}\`\n\n\`\`\`\n${text}\n\`\`\``
  ).join('\n\n')
}

function exampleBatch(): string {
  const ops = [
    { op: 'createBlock', ref: 'calc', name: 'Calculus 2', space: 'study' },
    {
      op: 'createNote',
      ref: 'd1',
      space: 'study',
      blocks: ['calc'],
      title: DIAGNOSTIC_CARD.title,
      text: DIAGNOSTIC_CARD.text,
      icon: DIAGNOSTIC_CARD.type.icon,
      color: DIAGNOSTIC_CARD.type.color
    },
    { op: 'link', from: 'd1', to: 'map' },
    { op: 'arrangeBlock', id: 'calc' }
  ]
  return `\`\`\`json\n{\n  "id": "2",\n  "ops": [\n${ops.map((o) => `    ${oneLine(o)}`).join(',\n')}\n  ]\n}\n\`\`\``
}

function typeTable(): string {
  const rows = CARD_TYPES.map(
    (t) => `| ${t.name} | ${t.perChapter} | \`${t.icon}\` | \`${t.color}\` | \`#${t.tag}\` |`
  )
  return [
    '| Type | Per chapter | Icon | Color | Tag |',
    '| --- | --- | --- | --- | --- |',
    ...rows
  ].join('\n')
}

export function studyGuide(): string {
  const buttons = ([1, 2, 3, 4] as const).map((r) => RATING_LABELS[r]).join(', ')
  return `# Note Plot: flashcard guide

The protocol above says how to change the folder. This part says what the study cards should be
and how to build them with the user.

## The idea

- The goal is to remember a subject for years, spending a few minutes a day.
- Cards that only state a formula or a theorem are dull, and the user gives up on them. Long
  problems are heavy, and the user puts them off. The middle ground: a few short cards per chapter,
  each about one decision or one intuition of the chapter.
- Every card can be answered in 30 seconds to 2 minutes, is about one idea, and is clearly right or
  wrong. The exception is the map card, which has a rubric.
- Aim for about 6 cards per chapter. More than 8 only if the user asks.

## The four card types

Each type has a fixed count, icon, color and tag, so the user recognizes it on the canvas and can
filter it with \`tag:\` in the search. The tags stay exactly as written here, whatever the user's
language: the user filters by them, and a future version of the app will look for \`#gerativo\`.

${typeTable()}

- **Map.** Title: asks the user to rebuild from memory the skeleton of the chapter: which tools or
  ideas exist and when to use each one. Text: the short list (5 to 8 branches) and, at the end, a
  fixed rubric with the names of the review buttons. The buttons are always ${buttons}, in any
  language: "${RUBRIC}"
- **Diagnostic.** Title: a concrete situation or expression and the question "Which tool would you
  use first, and why?". The user only decides the first step, without solving everything. Text: the
  tool, the reason in one line and a short check of 2 to 4 steps.
- **Why.** Title: a question of intuition ("Why does X hold?", "Why is Y not enough?"). Text: an
  explanation of 2 to 5 lines, ideally with a concrete or visual argument, ending with a key
  sentence.
- **Generative.** Title: asks the user to make up a new example of a kind of problem, unlike the one
  of the last review, and to solve it. Text: the method in steps, a checklist to check their own
  solution and a solved example for reference. The user trains the method instead of memorizing the
  answer to a fixed statement.

### Formulas

A card about a formula only goes in if the formula is very important and cannot be derived in about
a minute. Even then, ask for it inside a use ("To approximate $e^{0.1}$, which series do I use, and
with how many terms?"), never as "What is the formula for X?".

## Writing a card

A card is a note created with \`space: "study"\`. The title is the front and the text is the back.

- **Title.** One line, no line breaks: the app edits titles in a one-line field. There is no hard
  limit, but keep it under about 120 characters: it heads the card on the canvas and in the review.
  It may contain an inline formula; nothing else is formatted in it.
- **A front that needs more.** If the question needs a long or centered formula, a table or several
  lines, keep a short title, start the text with the rest of the question, then a line with only
  \`---\`, then the back. Without \`---\`, the whole text is the back.
- **Formulas.** The app renders LaTeX with KaTeX (see "Formatting" above): \`$...$\` inside a
  sentence, \`$$\` on lines of its own for a centered formula. Put every piece of math in \`$...$\`,
  even a single symbol, written in LaTeX: no Unicode math symbols and no LaTeX outside the dollars.
  In commands.json every backslash is doubled (\`"$\\\\frac{a}{b}$"\`). Read the \`warnings\` in each
  answer and fix any formula that did not render.
- **Layout.** Plain lines, a numbered list (\`1.\`) for steps, a blank line between parts. No
  headings and no decorative bold.
- **Tags.** The last line of the text, after a blank line, holds the hashtags of the type and of the
  chapter: \`#diagnostico #cap11-series\`. A chapter tag is \`cap\`, the number and a word or two, in
  lowercase, with no spaces or accents. The app reads hashtags in the text as tags, so
  \`tag:cap11-series\` finds the whole chapter.
- **Language.** Write the cards in the user's language. Only the type tags and the button names in
  the rubric stay as given here.

## Where cards come from

- Prefer cards born from the user's mistakes. Ask in which exercises they went wrong or got stuck
  choosing the method, and turn each one into a diagnostic card.
- If they send material (a chapter, an exercise list, a PDF, a summary), extract the decisions and
  the intuitions, not the list of theorems.

## Workflow

1. Ask which subject and chapter, and what material or mistakes the user has. Do not send \`begin\`
   before they answer.
2. Read board.json, or use \`search\` with \`space: "study"\` (for example \`tag:cap11-series\`), to see
   the cards that already exist for that chapter. Do not duplicate them.
3. **Propose before you create.** Show the list of cards in the chat (type, title and a short back)
   and wait for the user to cut, edit or approve it. Editing the proposal is part of how they
   study, so this step is mandatory.
4. After approval, send \`begin\` and then:
   - create one block per subject in the study tab (for example "Calculus 2") with \`createBlock\`
     and \`space: "study"\`, unless it already exists;
   - create the cards in that block with \`createNote\`, \`space: "study"\`, and the icon and color
     of the type;
   - wire (\`link\`) every diagnostic, why and generative card to the map card of the same chapter;
   - \`arrangeBlock\` the block, and finish with \`end\` and a one-sentence summary.
5. **Audit mode.** If the user asks you to review an existing deck, classify each card against this
   guide and propose rewrites (\`setText\` with \`baseHash\`), restyling (\`setStyle\`), merges and
   pauses (\`suspendCard\`). Never delete without explicit approval. Never answer cards and never
   touch review data: reviews are the record of what the user remembers. A rewritten card keeps its
   review history, and the app tells the user that it changed.

## Checklist for every card

- The title does not give the answer away.
- It can be answered in up to 2 minutes (map and generative cards may need paper).
- It is about one decision or one idea.
- The back gives the reason, not only the answer.
- Every formula is LaTeX in \`$...$\`, and it renders.
- The title is one line; the text is in the user's language and ends with the tags line.

## Example: chapter 11, sequences and series

One card of each type, as stored: the title, then the text of its .txt file.

${exampleCards()}

The diagnostic card in a batch, with its block, the wire to the map card (created earlier in the
session with \`"ref": "map"\`) and the arrangement:

${exampleBatch()}
`
}
