import path from 'path';
import { fileURLToPath } from 'url';
import { SourceManager } from './adapters/sourceManager.js';
import { budgetMetrics, hasComparableReturn, ratio, sumBy } from '../../frontend/src/utils/dashboardMetrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.resolve(__dirname, '..', 'config', 'sources.config.json');

const sm = new SourceManager(configPath);
const ds = await sm.reloadDataset('cli_verification');

const totLeads = ds.campaigns.reduce((a, c) => a + c.resultadosLeads, 0);
const totSpend = ds.campaigns.reduce((a, c) => a + c.importeGastado, 0);
const totMat = ds.cohorts.reduce((a, c) => a + c.matriculados, 0);
const totIngReal = ds.cohorts.reduce((a, c) => a + c.ingresoReal, 0);
const totPresup = ds.cohorts.reduce((a, c) => a + c.presupuestoAsignado, 0);
const totCohortSpend = ds.cohorts.reduce((a, c) => a + c.gastoMeta, 0);
const returnCohorts = ds.cohorts.filter(hasComparableReturn);
const returnSpend = sumBy(returnCohorts, 'gastoMeta');
const returnIncome = sumBy(returnCohorts, 'ingresoReal');
const budget = budgetMetrics(ds.cohorts);

console.log('=== VERIFICACIÓN DE MOTOR ANALÍTICO PUCP ===');
console.log('Cohortes únicos 2026:', ds.cohorts.length);
console.log('Campañas Meta Ads únicas (sin duplicado exacto):', ds.campaigns.length);
console.log('Snapshots mensuales 2026:', ds.monthlySnapshots.length);
console.log('Registros históricos FOR (2023-2026):', ds.historicalRecords.length);
console.log('Total Leads Meta Ads (Todas las campañas):', totLeads);
console.log('Total Inversión Meta Ads (Todas las campañas): S/', totSpend.toFixed(2));
console.log('Total Inversión Meta Ads (Vinculada cohortes 2026): S/', totCohortSpend.toFixed(2));
console.log('Total Presupuesto Asignado 2026 (Sin doble conteo): S/', totPresup.toFixed(2));
console.log('Total Matriculados 2026 (Sin doble conteo):', totMat);
console.log('Total Ingreso Real 2026 (Reconciliado): S/', totIngReal.toFixed(2));
console.log('Ediciones sin matrícula registrada en el consolidado:', ds.cohorts.filter(c => c.matriculaRegistrada === false).length);
console.log('Ejecución de presupuesto con techo (%):', budget.execution?.toFixed(2) ?? 'Sin presupuesto');
console.log('Ediciones comparables para retorno:', returnCohorts.length);
console.log('ROAS referencial (x):', ratio(returnIncome, returnSpend)?.toFixed(2) ?? 'Sin datos');
console.log('ROI publicitario referencial (%):', ratio((returnIncome - returnSpend) * 100, returnSpend)?.toFixed(1) ?? 'Sin datos');
console.log('Hallazgos de Auditoría:', ds.auditFindings.map(f => f.title));
