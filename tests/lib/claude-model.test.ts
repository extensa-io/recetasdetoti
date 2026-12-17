import { describe, it, expect, vi } from 'vitest';
import { CLAUDE_MODEL, claudeRequest, messageText } from '@/lib/claude-model';

describe('claude-model', () => {
  describe('claudeRequest', () => {
    it('pins the model, disables up-front thinking and sets effort', () => {
      expect(claudeRequest('low')).toEqual({
        model: CLAUDE_MODEL,
        thinking: { type: 'between_tools' },
        output_config: { effort: 'low' },
      });
      expect(CLAUDE_MODEL).toBe('claude-sonnet-5-5');
    });

    it('never includes sampling parameters', () => {
      const req = claudeRequest('high');
      expect(req).not.toHaveProperty('temperature');
      expect(req).not.toHaveProperty('top_p');
      expect(req).not.toHaveProperty('top_k');
    });
  });

  describe('messageText', () => {
    it('skips thinking blocks and joins text blocks', () => {
      const msg = {
        content: [
          { type: 'thinking', thinking: '', signature: 's' },
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'world' },
        ],
      } as any;
      expect(messageText(msg)).toBe('Hello world');
    });

    it('returns empty string when there is no text', () => {
      expect(messageText({ content: [] } as any)).toBe('');
      expect(messageText({ content: [{ type: 'thinking', thinking: '', signature: 's' }] } as any)).toBe('');
    });

    it('returns empty string on refusal', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(messageText({ stop_reason: 'refusal', content: [{ type: 'text', text: 'partial' }] } as any)).toBe('');
      warn.mockRestore();
    });
  });
});
