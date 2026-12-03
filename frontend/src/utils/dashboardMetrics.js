export const sumBy = (rows, field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);

export const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null;

export const hasComparableReturn = cohort => cohort.gastoMeta > 0 && cohort.ingresoRealRegistrado !== false;

export function budgetMetrics(cohorts) {
  const assigned = cohorts.filter(c => c.tienePresupuestoExplicito);
  const overBudget = assigned.filter(c => c.saldoPresupuesto < 0);
  const withoutBudget = cohorts.filter(c => !c.tienePresupuestoExplicito && c.gastoMeta > 0);
  const total = sumBy(assigned, 'presupuestoAsignado');
  const spent = sumBy(assigned, 'gastoMeta');
  return {
    total,
    spent,
    execution: ratio(spent * 100, total),
    overBudget,
    excess: -sumBy(overBudget, 'saldoPresupuesto'),
    withoutBudget,
    unbudgetedSpend: sumBy(withoutBudget, 'gastoMeta')
  };
}

export function groupProgramCuts(snapshots) {
  const programs = new Map();
  for (const snapshot of snapshots) {
    const { codigoBase, mesKey } = snapshot;
    if (!programs.has(codigoBase)) programs.set(codigoBase, new Map());
    const months = programs.get(codigoBase);
    const previous = months.get(mesKey);
    const matriculados = snapshot.matriculaRegistrada === false ? null : snapshot.matriculados;
    const gastoRegistrado = snapshot.gastoRegistrado ?? snapshot.gasto > 0;
    const leadsRegistrados = snapshot.leadsRegistrados ?? snapshot.leads > 0;
    months.set(mesKey, previous ? {
      ...previous,
      leads: previous.leads + snapshot.leads,
      leadsRegistrados: previous.leadsRegistrados || leadsRegistrados,
      gasto: previous.gasto + snapshot.gasto,
      gastoRegistrado: previous.gastoRegistrado || gastoRegistrado,
      gastoEsMensual: Boolean(previous.gastoEsMensual || snapshot.gastoEsMensual),
      matriculados: matriculados === null ? previous.matriculados : Math.max(previous.matriculados ?? 0, matriculados)
    } : { ...snapshot, matriculados, gastoRegistrado, leadsRegistrados });
  }
  return new Map([...programs].map(([code, months]) => [
    code, [...months.values()].sort((a, b) => a.mesOrden - b.mesOrden)
  ]));
}

export function summarizeCuts(snapshots) {
  const months = new Map();
  for (const cuts of groupProgramCuts(snapshots).values()) {
    for (const cut of cuts) {
      const month = months.get(cut.mesKey) || { mes: cut.mesLabel, orden: cut.mesOrden, cuts: [] };
      month.cuts.push(cut);
      months.set(cut.mesKey, month);
    }
  }
  return [...months.values()].sort((a, b) => a.orden - b.orden).map(({ mes, cuts }) => {
    const withEnrollments = cuts.filter(c => c.matriculados !== null);
    const withSpendAndLeads = cuts.filter(c => c.leads > 0 && c.gastoRegistrado);
    return {
      mes,
      programas: cuts.length,
      conMatriculas: withEnrollments.length,
      matriculados: withEnrollments.length ? sumBy(withEnrollments, 'matriculados') : null,
      leads: cuts.some(c => c.leadsRegistrados) ? sumBy(cuts, 'leads') : null,
      gasto: cuts.some(c => c.gastoRegistrado) ? sumBy(cuts, 'gasto') : null,
      cpl: ratio(sumBy(withSpendAndLeads, 'gasto'), sumBy(withSpendAndLeads, 'leads'))
    };
  });
}
