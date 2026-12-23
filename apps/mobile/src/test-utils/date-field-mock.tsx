import { TextInput } from 'react-native';

/** Stand-in for the native date picker: a text box holding YYYY-MM-DD. */
export function DateField({ testID, value, onChange }: { testID?: string; value: string; onChange: (v: string) => void }) {
  return <TextInput testID={testID} value={value} onChangeText={onChange} />;
}
