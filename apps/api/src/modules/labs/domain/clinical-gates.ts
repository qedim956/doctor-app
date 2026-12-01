/**
 * Clinical approval gates (CLAUDE.md §25). Until the nephrologist
 * approves a gate, the related result is NOT shown to patients.
 *
 * TODO(K4): eGFR formula (CKD-EPI 2021) and staging need the nephrologist's approval
 * (CLAUDE.md §25). Doctors still see the value, marked
 * as pending approval. Flip to true only with the signed-off gate.
 */
export const EGFR_APPROVED_FOR_PATIENTS = false;
