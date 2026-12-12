/** Operazioni su titoli importate dalle banche: registro separato dal valore degli investimenti. */
import { h } from '../../ui/dom.js';
import { button, card, toneOf, lookup } from '../../ui/components.js';
import { openModal } from '../../ui/modal.js';
import { INVESTMENT_OPS, ASSET_CLASSES } from '../../core/constants.js';
import { formatMoney, formatSigned } from '../../core/money.js';
import { formatDate } from '../../core/dates.js';
import { formatQuantity } from '../../core/tracking.js';
import { positions } from '../../importing/plan.js';

const net = (op) => op.amountCents + op.feeCents + op.taxCents;

function detail(ctx, position) {
  const names = lookup(ctx.state);
  openModal({
    title: position.name,
    size: 'wide',
    body: [
      h('p', { class: 'muted' }, [position.isin, ASSET_CLASSES[position.assetClass]].filter(Boolean).join(' · ')),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Operazione'), h('th', { class: 'num' }, 'Quote'),
          h('th', { class: 'num' }, 'Importo'), h('th', { class: 'num' }, 'Commissioni'), h('th', { class: 'num' }, 'Imposte'),
          h('th', { class: 'num' }, 'Netto'), h('th', {}, 'Conto'))),
        h('tbody', {}, [...position.operations].reverse().map((op) => h('tr', {},
          h('td', { class: 'nowrap' }, formatDate(op.date)),
          h('td', {}, INVESTMENT_OPS[op.kind]),
          h('td', { class: 'num' }, op.quantity ? formatQuantity(op.quantity) : ''),
          h('td', { class: 'num' }, formatSigned(op.amountCents)),
          h('td', { class: 'num' }, op.feeCents ? formatSigned(op.feeCents) : ''),
          h('td', { class: 'num' }, op.taxCents ? formatSigned(op.taxCents) : ''),
          h('td', { class: `num ${toneOf(net(op))}` }, formatSigned(net(op))),
          h('td', {}, names.accountName(op.accountId))))))),
    ],
  });
}

export function importedOperations(ctx) {
  const list = positions(ctx.state.investmentOps);
  if (!list.length) return null;
  return card('Operazioni su titoli importate',
    h('p', { class: 'muted' }, 'Acquisti, vendite, cedole, dividendi e rimborsi letti dai file della banca. Sono separati dalla liquidità e non cambiano il valore degli investimenti qui sopra, che resta quello che aggiorni tu.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Strumento'), h('th', { class: 'num' }, 'Quote'), h('th', { class: 'num' }, 'Pagato'),
        h('th', { class: 'num' }, 'Vendite e rimborsi'), h('th', { class: 'num' }, 'Cedole e dividendi'), h('th', {}, 'Stato'), h('th', {}))),
      h('tbody', {}, list.map((p) => h('tr', {},
        h('td', {}, h('span', { class: 'cell-main' }, p.name),
          h('span', { class: 'cell-sub' }, [p.isin, ASSET_CLASSES[p.assetClass], `${p.operations.length} operazioni`].filter(Boolean).join(' · '))),
        h('td', { class: 'num' }, formatQuantity(Math.max(p.quantity, 0))),
        h('td', { class: 'num' }, formatMoney(p.paidCents)),
        h('td', { class: 'num' }, formatMoney(p.receivedCents)),
        h('td', { class: 'num' }, formatMoney(p.incomeCents)),
        h('td', {}, p.status === 'closed'
          ? h('span', { class: toneOf(p.resultCents) }, `Chiusa · ${formatSigned(p.resultCents)}`)
          : h('span', { class: 'muted' }, p.status === 'open' ? 'Aperta' : 'Acquisti precedenti al file')),
        h('td', { class: 'num' }, button('', { variant: 'ghost', iconName: 'history', small: true, title: `Operazioni di ${p.name}`, onClick: () => detail(ctx, p) }))))))));
}
