import { v5 as uuidv5 } from 'uuid'

// Namespace for risk ids. Changing it, or the name format in `toRiskId`,
// changes the id of every risk, breaking every stored `risk_id` and every link
// the backoffice holds.
const RISK_ID_NAMESPACE = '4ea6a0e1-dd9b-49cf-a467-a5eb40e5716f'

/**
 * Derive the id of a risk from its disease and strain, as a UUID version 5.
 * Every assessment of the same disease and strain has the same id.
 * @param {{ code: string, strain?: string }} risk - Disease code and optional strain
 * @returns {string} The risk id
 */
export function toRiskId({ code, strain }) {
  return uuidv5(`${code}|${strain ?? ''}`, RISK_ID_NAMESPACE)
}
