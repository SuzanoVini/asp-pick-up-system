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
