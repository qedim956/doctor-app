import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { askAssistantSchema, ASSISTANT_LIMITS } from '@clinic/domain';
import type { AssistantMessage } from '@clinic/api-client';
import { AppText, Button, ErrorBanner, NoticeBanner } from '../src/components/ui';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { useI18n } from '../src/i18n/I18nProvider';
import { txt } from '../src/i18n/translate';
import { useTheme } from '../src/theme/useTheme';

/**
 * AI nutrition assistant (CLAUDE.md §10, §12). Explains the patient's approved information;
 * the server refuses while the assistant awaits clinical approval.
 */
export default function AssistantScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const patientId = usePatientId();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Oldest first for display.
  const [messages, setMessages] = useState<AssistantMessage[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const page = await api.assistant.list(patientId, { limit: 30 });
      setMessages([...page.items].reverse());
      setOlderCursor(page.nextCursor);
      setAvailable(page.available);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadOlder = async () => {
    if (!olderCursor) return;
    try {
      const page = await api.assistant.list(patientId, { limit: 30, cursor: olderCursor });
      setMessages((m) => [...[...page.items].reverse(), ...(m ?? [])]);
      setOlderCursor(page.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const send = async () => {
    const parsed = askAssistantSchema.safeParse({ text });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? ''));
    setBusy(true);
    setError(null);
    try {
      const r = await api.assistant.ask(patientId, parsed.data);
      setMessages((m) => [...(m ?? []), r.question, r.answer]);
      setText('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="gap-3 p-4"
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        <NoticeBanner message={t('assistant.disclaimer')} />
        {!available && <NoticeBanner message={t('assistant.notApproved')} />}
        {olderCursor && <Button variant="secondary" title={t('assistant.older')} onPress={() => void loadOlder()} />}
        {messages === null && !error && <ActivityIndicator color={colors.primary} />}
        {messages?.length === 0 && available && <AppText variant="caption">{t('assistant.empty')}</AppText>}
        {messages?.map((m) => (
          <View
            key={m.id}
            className={`max-w-[85%] gap-1 rounded-2xl px-4 py-3 ${m.role === 'patient' ? 'self-end bg-primary' : 'self-start bg-surface'}`}
          >
            <AppText variant="caption" className={m.role === 'patient' ? 'text-primary-foreground' : ''}>
              {m.role === 'patient' ? t('assistant.you') : t('assistant.ai')}
            </AppText>
            <AppText className={m.role === 'patient' ? 'text-primary-foreground' : ''} selectable>
              {m.text}
            </AppText>
          </View>
        ))}
        {busy && <AppText variant="caption">{t('assistant.thinking')}</AppText>}
        {error && <ErrorBanner message={error} />}
      </ScrollView>
      <View className="flex-row items-end gap-2 border-t border-border bg-surface p-3">
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('assistant.placeholder')}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={ASSISTANT_LIMITS.messageMaxChars}
          editable={available && !busy}
          accessibilityLabel={t('assistant.placeholder')}
          className="max-h-32 min-h-12 flex-1 rounded-2xl border border-border bg-background px-4 py-3 text-base text-foreground"
        />
        <View className="w-28">
          <Button title={t('assistant.send')} onPress={() => void send()} loading={busy} disabled={!available || !text.trim()} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
