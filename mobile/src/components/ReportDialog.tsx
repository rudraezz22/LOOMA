import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Chip, Dialog, Field, Title } from '@/components/ui';
import { friendlyError } from '@/lib/format';
import { space } from '@/theme';

const REASONS = [
  'Spam or scam',
  'Harassment or bullying',
  'Impersonation',
  'Sexual or unsafe content',
  'Hate or threats',
  'Wrong points charge',
  'Other',
];

export function ReportDialog({
  visible,
  title = 'Report something',
  reasons = REASONS,
  submitLabel = 'Send report',
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title?: string;
  reasons?: string[];
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (reason: string, details: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason('');
      setDetails('');
      setError('');
      setLoading(false);
    }
  }, [visible]);

  async function submit() {
    if (!reason) {
      setError('Choose a reason first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onSubmit(reason, details.trim());
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog visible={visible} onClose={onClose}>
      <Title size={24}>{title}</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {reasons.map((item) => (
          <Chip key={item} label={item} selected={reason === item} onPress={() => setReason(item)} />
        ))}
      </View>
      <Field
        label="Details (optional)"
        value={details}
        onChangeText={setDetails}
        placeholder="Tell the safety team what happened"
        multiline
        maxLength={500}
      />
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} disabled={loading} />
        <Button title={submitLabel} onPress={submit} loading={loading} style={{ flex: 1 }} />
      </View>
    </Dialog>
  );
}
