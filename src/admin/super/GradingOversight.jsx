// Super admin: the existing read-only grading oversight panel, inside the admin layout.
import React from 'react';
import AdminPanel from '../../components/AdminPanel';
import { Card, Page } from '../ui';

export default function GradingOversight({ darkMode }) {
  return (
    <Page title="Grading oversight" intro="Read-only view of workspaces, submissions and grades. AI detection is a signal, not proof.">
      <Card>
        <AdminPanel darkMode={darkMode} />
      </Card>
    </Page>
  );
}
