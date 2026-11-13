// Desenha a árvore de core/rich.ts: títulos, listas, tabelas, quadros de destaque, código, fórmulas
// (KaTeX) e lacunas. Só mostra: o texto continua sendo o .txt, e a visão "Texto" é o editor de sempre.

import { Check } from 'lucide-react'
import { Fragment, memo, useMemo } from 'react'
import {
  inlineText,
  parseInline,
  parseRich,
  type Block,
  type CalloutKind,
  type Inline,
  type ListBlock,
  type RichOptions
} from '../../../core/rich'
import { createKatexRenderer, type MathRenderer } from '../../../shared/math'
import 'katex/dist/katex.min.css'

const katexRenderer = createKatexRenderer()

const CALLOUT_LABEL: Record<CalloutKind, string> = {
  note: 'Nota',
  tip: 'Dica',
  important: 'Importante',
  warning: 'Atenção',
  caution: 'Cuidado',
  example: 'Exemplo'
}

interface Ctx {
  math: MathRenderer
  onToggleTask?: (index: number) => void
  onLink: (href: string) => void
}

/** Abre no navegador do sistema; a janela do app nunca navega para o endereço. */
function openExternally(href: string): void {
  void window.notePlot?.openExternal?.(href)
}

function MathView({
  tex,
  display,
  math
}: {
  tex: string
  display: boolean
  math: MathRenderer
}): React.JSX.Element {
  const result = math.render(tex, display)
  if (!result.ok) {
    // Fórmula inválida não some nem quebra a nota: fica o código, marcado, com o motivo na dica.
    return (
      <code
        className="rich-math-error"
        data-testid="math-error"
        title={`Fórmula inválida: ${result.error}`}
      >
        {display ? `$$${tex}$$` : `$${tex}$`}
      </code>
    )
  }
  const Tag = display ? 'div' : 'span'
  return (
    <Tag
      className={display ? 'rich-math rich-math-block' : 'rich-math'}
      data-testid="math"
      data-tex={tex}
      // HTML gerado pelo KaTeX com trust desligado (ver shared/math.ts), nunca texto da nota cru.
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  )
}

function Inlines({ nodes, ctx }: { nodes: Inline[]; ctx: Ctx }): React.JSX.Element {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <Fragment key={i}>{n.v}</Fragment>
          case 'br':
            return <br key={i} />
          case 'bold':
            return (
              <strong key={i}>
                <Inlines nodes={n.c} ctx={ctx} />
              </strong>
            )
          case 'italic':
            return (
              <em key={i}>
                <Inlines nodes={n.c} ctx={ctx} />
              </em>
            )
          case 'strike':
            return (
              <s key={i}>
                <Inlines nodes={n.c} ctx={ctx} />
              </s>
            )
          case 'mark':
            return (
              <mark key={i}>
                <Inlines nodes={n.c} ctx={ctx} />
              </mark>
            )
          case 'code':
            return <code key={i}>{n.v}</code>
          case 'math':
            return <MathView key={i} tex={n.v} display={n.display} math={ctx.math} />
          case 'link':
            return (
              <a
                key={i}
                href={n.href}
                title={n.href}
                className="nodrag"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  ctx.onLink(n.href)
                }}
              >
                <Inlines nodes={n.c} ctx={ctx} />
              </a>
            )
          case 'blank':
            return (
              <span key={i} className="rich-blank" data-testid="blank">
                {n.hint ?? '…'}
              </span>
            )
          case 'answer':
            return (
              <span key={i} className="rich-answer" data-testid="answer">
                <Inlines nodes={n.c} ctx={ctx} />
              </span>
            )
        }
      })}
    </>
  )
}

function ListView({ list, ctx }: { list: ListBlock; ctx: Ctx }): React.JSX.Element {
  const Tag = list.ordered ? 'ol' : 'ul'
  const hasTasks = list.items.some((item) => item.task)
  return (
    <Tag
      className={hasTasks ? 'rich-tasks' : undefined}
      start={list.ordered && list.start !== 1 ? list.start : undefined}
    >
      {list.items.map((item, i) => {
        const { task } = item
        const index = task?.index ?? null
        const canToggle = index !== null && ctx.onToggleTask !== undefined
        return (
          <li
            key={i}
            className={task ? 'check-item' : undefined}
            data-checked={task?.checked || undefined}
          >
            {task && (
              <button
                type="button"
                role="checkbox"
                aria-checked={task.checked}
                aria-label={inlineText(item.c) || 'Tarefa'}
                className="check-box nodrag"
                disabled={!canToggle}
                title={!canToggle ? undefined : task.checked ? 'Desmarcar' : 'Marcar como feita'}
                onClick={(e) => {
                  e.stopPropagation()
                  if (index !== null) ctx.onToggleTask?.(index)
                }}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {task.checked && <Check size={10} strokeWidth={3} aria-hidden />}
              </button>
            )}
            <span className={task ? 'check-label' : undefined}>
              <Inlines nodes={item.c} ctx={ctx} />
            </span>
            {item.children.map((child, j) => (
              <ListView key={j} list={child} ctx={ctx} />
            ))}
          </li>
        )
      })}
    </Tag>
  )
}

function Blocks({ blocks, ctx }: { blocks: Block[]; ctx: Ctx }): React.JSX.Element {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'heading': {
            const Tag = `h${b.level}` as 'h1'
            return (
              <Tag key={i}>
                <Inlines nodes={b.c} ctx={ctx} />
              </Tag>
            )
          }
          case 'paragraph':
            return (
              <p key={i}>
                <Inlines nodes={b.c} ctx={ctx} />
              </p>
            )
          case 'list':
            return <ListView key={i} list={b} ctx={ctx} />
          case 'rule':
            return <hr key={i} />
          case 'code':
            return (
              <pre key={i} className="rich-code" data-lang={b.lang || undefined}>
                <code>{b.v}</code>
              </pre>
            )
          case 'math':
            return <MathView key={i} tex={b.v} display math={ctx.math} />
          case 'quote':
            return b.kind ? (
              <aside key={i} className="rich-callout" data-kind={b.kind} role="note">
                <div className="rich-callout-title">
                  {b.title.length > 0 ? (
                    <Inlines nodes={b.title} ctx={ctx} />
                  ) : (
                    CALLOUT_LABEL[b.kind]
                  )}
                </div>
                <Blocks blocks={b.blocks} ctx={ctx} />
              </aside>
            ) : (
              <blockquote key={i}>
                <Blocks blocks={b.blocks} ctx={ctx} />
              </blockquote>
            )
          case 'table':
            return (
              <div key={i} className="rich-table">
                <table>
                  <thead>
                    <tr>
                      {b.head.map((cell, col) => (
                        <th key={col} style={{ textAlign: b.align[col] ?? undefined }}>
                          <Inlines nodes={cell} ctx={ctx} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, col) => (
                          <td key={col} style={{ textAlign: b.align[col] ?? undefined }}>
                            <Inlines nodes={cell} ctx={ctx} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
        }
      })}
    </>
  )
}

export interface RichTextProps extends RichOptions {
  source: string
  /** Clique na caixinha de uma tarefa; sem isto, as caixinhas são só leitura. */
  onToggleTask?: (index: number) => void
  onLink?: (href: string) => void
  /** Renderizador de fórmulas (KaTeX por padrão; os testes podem trocar). */
  math?: MathRenderer
  className?: string
  testId?: string
}

export const RichText = memo(function RichText({
  source,
  cloze,
  onToggleTask,
  onLink = openExternally,
  math = katexRenderer,
  className,
  testId
}: RichTextProps): React.JSX.Element {
  const blocks = useMemo(() => parseRich(source, { cloze }), [source, cloze])
  return (
    <div className={className ? `rich ${className}` : 'rich'} data-testid={testId}>
      <Blocks blocks={blocks} ctx={{ math, onToggleTask, onLink }} />
    </div>
  )
})

/** Uma linha só (títulos): fórmulas e ênfase, sem blocos. */
export const RichInline = memo(function RichInline({
  source,
  cloze,
  math = katexRenderer
}: {
  source: string
  cloze?: RichOptions['cloze']
  math?: MathRenderer
}): React.JSX.Element {
  const nodes = useMemo(() => parseInline(source, { cloze }), [source, cloze])
  return <Inlines nodes={nodes} ctx={{ math, onLink: openExternally }} />
})

/** Título que talvez tenha fórmula: só passa pelo interpretador se tiver cara de ter. */
export const hasInlineMath = (text: string): boolean => text.includes('$') || text.includes('\\(')
