import { ConsentsView } from '../src/components/ConsentsView';
import { usePatientId } from '../src/lib/auth/AuthProvider';

/** Profile → consents and privacy (CLAUDE.md §12, §19). */
export default function ConsentsScreen() {
  return <ConsentsView patientId={usePatientId()} />;
}
