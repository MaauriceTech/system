import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProofUpload } from './ProofUpload';
import { processAndShrinkImage } from '../../utils/image';

describe('ProofUpload Component (T-4.4)', () => {
  it('renders upload trigger with helper text', () => {
    render(<ProofUpload onChange={vi.fn()} />);

    expect(screen.getByText(/Completion Proof/i)).toBeInTheDocument();
    expect(screen.getByText(/Click or tap to upload photo/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Upload receipt, delivery photo, or completed errand confirmation/i),
    ).toBeInTheDocument();
  });

  it('rejects invalid file types in processAndShrinkImage', async () => {
    const invalidFile = new File(['mock content'], 'test.txt', { type: 'text/plain' });
    await expect(processAndShrinkImage(invalidFile)).rejects.toThrow(
      'Only JPG and PNG image files are supported.',
    );
  });

  it('rejects files exceeding 2MB limit in processAndShrinkImage', async () => {
    // 3MB file
    const largeFile = new File([new Uint8Array(3 * 1024 * 1024)], 'large.jpg', {
      type: 'image/jpeg',
    });
    await expect(processAndShrinkImage(largeFile)).rejects.toThrow(
      'File size exceeds the 2 MB limit.',
    );
  });

  it('renders preview when value is provided and allows removal', () => {
    const mockOnChange = vi.fn();
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    render(<ProofUpload value={dataUrl} onChange={mockOnChange} />);

    expect(screen.getByText(/Proof photo ready/i)).toBeInTheDocument();
    const img = screen.getByAltText(/Uploaded proof preview/i);
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', dataUrl);

    const removeBtn = screen.getByRole('button', { name: /remove proof photo/i });
    fireEvent.click(removeBtn);

    expect(mockOnChange).toHaveBeenCalledWith(null);
  });

  it('handles file selection and errors properly in the UI', async () => {
    const mockOnChange = vi.fn();
    render(<ProofUpload onChange={mockOnChange} />);

    const input = screen.getByLabelText(/Upload proof file/i);
    const oversizedFile = new File([new Uint8Array(3 * 1024 * 1024)], 'too_big.png', {
      type: 'image/png',
    });

    fireEvent.change(input, { target: { files: [oversizedFile] } });

    await waitFor(() => {
      expect(screen.getByText(/File size exceeds the 2 MB limit/i)).toBeInTheDocument();
    });
    expect(mockOnChange).not.toHaveBeenCalled();
  });
});
