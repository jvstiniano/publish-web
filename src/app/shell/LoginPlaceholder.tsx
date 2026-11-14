import { Box, Center, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { HealthStatusBadge } from '@/app/shell/HealthStatusBadge';
import { Monogram } from '@/shared/ui/Monogram';
import { ColorSchemeToggle } from '@/shared/ui/theme/ColorSchemeToggle';

export function LoginPlaceholder() {
  return (
    <Box style={{ minHeight: '100vh', backgroundColor: 'var(--mp-bg)' }}>
      <Box className="mp-aurora-bar" />
      <Center style={{ minHeight: 'calc(100vh - 3px)' }} p="md">
        <Paper p="xl" withBorder maw={440} w="100%" style={{ borderColor: 'var(--mp-border)' }}>
          <Stack gap="md">
            <Group justify="space-between">
              <Group gap="xs">
                <Monogram size={30} />
                <Title order={2}>MyPublish — Conecta</Title>
              </Group>
              <ColorSchemeToggle />
            </Group>
            <Text size="sm" c="dimmed">
              Fundaciones C0 verificadas. El acceso de identidad (F01) se conectará en C1.
            </Text>
            <Group justify="space-between">
              <HealthStatusBadge />
            </Group>
          </Stack>
        </Paper>
      </Center>
    </Box>
  );
}
