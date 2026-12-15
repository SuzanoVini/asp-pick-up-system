import { whatsAppMessage } from '../deliver-files';

describe('whatsAppMessage', () => {
  it('lists each trip with its driver tagged', () => {
    const files = [
      { filename: 'a.pdf', base64: '', caption: 'Van One (1st Group): @Alex' },
      { filename: 'b.pdf', base64: '' },
    ];
    expect(whatsAppMessage(files)).toBe('Van One (1st Group): @Alex\nb.pdf');
  });
});

describe('zipFiles', () => {
  it('stores every file whole in one zip', async () => {
    const { zipFiles } = await import('../deliver-files');
    const zip = await zipFiles(
      [new File(['one'], 'a.pdf'), new File(['second'], 'b.pdf')],
      'Routes.zip'
    );
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const view = new DataView(bytes.buffer);
    // Two local headers, two directory entries, one end record.
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 12, true)).toBe(2);
    // CRC-32 of "one", as any zip tool computes it.
    expect(view.getUint32(14, true)).toBe(0x7a6c86f1);
    expect(new TextDecoder().decode(bytes.slice(30, 35))).toBe('a.pdf');
  });
});
