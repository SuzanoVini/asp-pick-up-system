import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDialog } from '../ConfirmDialog';

const dialog = (typeToConfirm?: string) =>
  renderToStaticMarkup(
    createElement(ConfirmDialog, {
      open: true,
      title: 'Delete child',
      message: 'Gone for good.',
      confirmLabel: 'Delete',
      ...(typeToConfirm ? { typeToConfirm } : {}),
      onConfirm: () => undefined,
      onCancel: () => undefined,
    })
  );

describe('ConfirmDialog', () => {
  it('keeps the button off until the word is typed', () => {
    expect(dialog('DELETE')).toContain('Type <strong>DELETE</strong> to confirm');
    expect(dialog('DELETE')).toMatch(/<button type="button" disabled=""[^>]*>Delete<\/button>/);
  });

  it('acts straight away when no word is asked for', () => {
    expect(dialog()).not.toContain('disabled=""');
  });
});
