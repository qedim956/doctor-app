import { LanguageSwitcher } from '@/components/language-switcher';
import { LoginForm } from './login-form';

export default function LoginPage() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 p-6">
      <LoginForm />
      <LanguageSwitcher />
    </main>
  );
}
