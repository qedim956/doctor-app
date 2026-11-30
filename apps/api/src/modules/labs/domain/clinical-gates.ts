/**
 * Clinical approval gates (developer_texniki_plan_v2.0.md §19). Until the nephrologist
 * approves a gate, the related result is NOT shown to patients.
 *
 * TODO(K4): eGFR formula (CKD-EPI 2021) and staging need the nephrologist's approval
 * (plan §12: "nefroloq təsdiqi ilə işə düşür"). Doctors still see the value, marked
 * as pending approval. Flip to true only with the signed-off gate.
 */
export const EGFR_APPROVED_FOR_PATIENTS = false;
