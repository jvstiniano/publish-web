import { Paper, Stack, Text, Title } from '@mantine/core';

interface WavePlaceholderProps {
  title: string;
  description: string;
}

export function WavePlaceholderPage({ title, description }: WavePlaceholderProps) {
  return (
    <Paper p="lg" withBorder radius="md" style={{ borderColor: 'var(--mp-border)' }}>
      <Stack gap="xs">
        <Title order={2}>{title}</Title>
        <Text size="sm" c="dimmed">
          {description}
        </Text>
      </Stack>
    </Paper>
  );
}
