import { metricValue, type AggregateInput } from './aggregate';
import { METRICS, parsedMetric, type MetricKey } from './parse';
import type { SurveyMetric } from './presentation';
import type { residentConditionReports } from '@/lib/resident-conditions';

type Sample = { value: number; year: number; calculated: boolean };
function summarize(key: MetricKey, samples: Sample[]): SurveyMetric {
  const values = samples.map(sample => sample.value).sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  const value = METRICS[key].method === 'MEDIAN'
    ? values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
    : values.reduce((sum, value) => sum + value, 0) / values.length;
  return { key, value: Math.round(value * 10) / 10, respondents: samples.length, method: METRICS[key].method,
    calculated: samples.some(sample => sample.calculated), startYear: Math.min(...samples.map(sample => sample.year)), endYear: Math.max(...samples.map(sample => sample.year)) };
}

// Recompute from individual numeric answers: medians cannot be merged from
// group medians, and already-rounded means must not become input observations.
export function combineConditionMetrics(external: SurveyMetric[], rows: AggregateInput[], reports: ReturnType<typeof residentConditionReports>): SurveyMetric[] {
  return (Object.keys(METRICS) as MetricKey[]).flatMap(key => {
    const approved = external.find(metric => metric.key === key);
    const native = reports.flatMap(report => report.values[key] === undefined ? [] : [{ value: report.values[key]!, year: report.year, calculated: key === 'hours' }]);
    if (!native.length) return approved ? [approved] : [];
    const survey = approved ? rows.flatMap(row => {
      const value = metricValue(row, key);
      return value === null ? [] : [{ value, year: row.reportYear!, calculated: parsedMetric(row.normalized, key).calculated }];
    }) : [];
    if (approved) {
      const actual = survey.length ? summarize(key, survey) : null;
      // Individual source rows are only inputs to an already-published metric.
      // A stale/incomplete source must not silently change its reviewed sample.
      if (!actual || actual.respondents !== approved.respondents || actual.value !== approved.value || actual.startYear !== approved.startYear || actual.endYear !== approved.endYear || actual.calculated !== approved.calculated) {
        throw new Error('Resident survey numeric inputs do not match the published aggregate');
      }
    }
    return [{ ...summarize(key, [...survey, ...native]), surveyReports: survey.length, siteReports: native.length }];
  });
}
