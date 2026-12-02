import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlatformHelp from './platformHelp';
import { getPlatformHelp } from '../../../util/platformHelp';
vi.mock('../../../util/platformHelp', async original => ({ ...await original(), getPlatformHelp: vi.fn() }));
const answer = { topic: 'OVERVIEW', title: 'MEDIATA', explanation: 'Platform guidance', steps: ['Choose a project.'], limitations: ['Review clinical mappings.'] };
beforeEach(() => { vi.clearAllMocks(); getPlatformHelp.mockResolvedValue(answer); });
describe('platform help controls', () => {
  it('needs no project or dataset and asks only for maintained platform guidance', async () => {
    render(<><div id="overlay" /><PlatformHelp /></>);
    expect(getPlatformHelp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Platform help', exact: true }));
    await screen.findByText('Platform guidance');
    expect(getPlatformHelp).toHaveBeenCalledWith('OVERVIEW', '', expect.any(AbortSignal));
    fireEvent.change(screen.getByLabelText('Platform question'), { target: { value: 'How do I harmonize datasets?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find answer' }));
    await waitFor(() => expect(getPlatformHelp).toHaveBeenCalledWith('AUTO', 'How do I harmonize datasets?', expect.any(AbortSignal)));
    expect(screen.getByText('Do not include patient details or credentials.')).toBeInTheDocument();
  });
  it('offers explicit topics rather than requiring an open-ended chat request', async () => {
    render(<><div id="overlay" /><PlatformHelp /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Platform help', exact: true }));
    await screen.findByText('Platform guidance');
    fireEvent.change(screen.getByLabelText('Help topic'), { target: { value: 'PRIVACY' } });
    await waitFor(() => expect(getPlatformHelp).toHaveBeenCalledWith('PRIVACY', '', expect.any(AbortSignal)));
  });
});
