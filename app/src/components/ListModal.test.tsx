import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { ListModal } from './ListModal';

vi.mock('../services/sound', () => ({ playSound: vi.fn() }));

afterEach(cleanup);

describe('ListModal focus', () => {
  it('追加ダイアログを開くと、リスト名の入力にフォーカスが当たる', async () => {
    render(<ListModal open mode="add" lang="ja" onConfirm={() => {}} onClose={() => {}} />);
    const input = await screen.findByRole('textbox');
    // 閉じるボタンなど他の要素にフォーカスを奪われても、最終的に入力に残ること
    await new Promise((r) => setTimeout(r, 300));
    expect(document.activeElement).toBe(input);
  });

  it('名前変更ダイアログでも入力にフォーカスが当たる', async () => {
    render(<ListModal open mode="rename" initialName="Work" lang="en" onConfirm={() => {}} onClose={() => {}} />);
    const input = await screen.findByRole('textbox');
    await waitFor(() => expect(document.activeElement).toBe(input));
    await new Promise((r) => setTimeout(r, 300));
    expect(document.activeElement).toBe(input);
  });
});
