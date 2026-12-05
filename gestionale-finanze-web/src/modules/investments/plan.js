/** PAC: impostazione del piano e conferma delle rate. */
import { h } from '../../ui/dom.js';
import { button, notice } from '../../ui/components.js';
import { field, amountInput, dateInput, readDate, readAmount } from '../../ui/fields.js';
import { formModal } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { planDue, planProposal } from '../../core/tracking.js';
import { formatMoney } from '../../core/money.js';
import { todayISO, formatDate } from '../../core/dates.js';
import { openInstalmentForm } from './tracked.js';

export function openPlanForm(ctx, inv) {
  const { plan } = inv.tracking;
  const modal = formModal({
    title: `PAC mensile · ${inv.name}`,
    fields: [
      field('Importo mensile in quote (€)', amountInput('amount', plan?.amountCents), { name: 'amount' }),
      field('Commissioni per rata', amountInput('fees', plan?.feesCents ?? 0), { name: 'fees' }),
      field('Data della prossima rata', dateInput('next', plan?.next ?? todayISO()), { name: 'next', wide: true }),
      h('p', { class: 'hint wide' }, 'Ogni mese, dallo stesso giorno, l\'app propone la rata: la controlli con l\'eseguito della banca e la confermi. Nulla viene registrato da solo. Se le quote già inserite comprendono la rata di questo mese, indica come prossima quella del mese venturo.'),
      plan && h('div', { class: 'wide' }, button('Disattiva il PAC', {
        variant: 'ghost', iconName: 'trash',
        onClick: async () => { await ctx.repo.setPlan(inv.id, null); modal.close(); toast('PAC disattivato'); },
      })),
    ],
    async onSubmit(form) {
      const next = readDate(form, 'next');
      // il giorno scelto resta quello anche dopo un mese più corto
      const day = next === plan?.next ? plan.day : Number(next.slice(8));
      await ctx.repo.setPlan(inv.id, { amountCents: readAmount(form, 'amount'), feesCents: readAmount(form, 'fees'), next, day });
      toast('PAC salvato');
    },
  });
}

export const duePlans = (state) => state.investments.filter((i) => planDue(i.tracking?.plan, todayISO()));

export function planBanners(ctx) {
  return duePlans(ctx.state).map((inv) => {
    const { plan, prices } = inv.tracking;
    return h('div', { class: 'plan-due' },
      notice(`PAC ${inv.name}: rata di ${formatMoney(plan.amountCents)} del ${formatDate(plan.next)} da registrare.`, 'warning'),
      button('Controlla e registra', { variant: 'primary', small: true, onClick: () => openInstalmentForm(ctx, inv, planProposal(plan, prices)) }),
      button('Salta', {
        small: true, title: `Salta la rata di ${inv.name}`,
        onClick: async () => { await ctx.repo.closePlanInstalment(inv.id, plan.next, null); toast('Rata saltata'); },
      }));
  });
}
