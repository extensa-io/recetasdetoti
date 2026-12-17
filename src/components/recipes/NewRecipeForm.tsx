'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { readJsonResponse } from '@/lib/read-json-response';
import { MAX_UPLOAD_BYTES, fitsUploadLimit, formatMegabytes } from '@/lib/upload-limits';
import styles from './NewRecipeForm.module.css';

type InputMode = 'text' | 'image' | 'url';

interface ImageData {
  file: File;
  preview: string;
  data: string;
  mediaType: string;
}

interface PdfData {
  file: File;
  data: string;
}

// Files are sent base64-encoded in one JSON request, so the real ceiling is the
// hosting platform's request body limit, not Anthropic's. See upload-limits.ts.
const UPLOAD_LIMIT_LABEL = formatMegabytes(MAX_UPLOAD_BYTES);

export function NewRecipeForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [recipeText, setRecipeText] = useState('');
  const [recipeUrl, setRecipeUrl] = useState('');
  const [images, setImages] = useState<ImageData[]>([]);
  const [pdf, setPdf] = useState<PdfData | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleModeChange = (mode: InputMode) => {
    setInputMode(mode);
    setError(null);
    setExtractedText('');
  };

  const clearFiles = () => {
    images.forEach(img => URL.revokeObjectURL(img.preview));
    setImages([]);
    setPdf(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const convertToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data URL prefix to get just base64 data
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setError(null);
    setExtractedText('');

    const fileArray = Array.from(files);
    const pdfFile = fileArray.find(f => f.type === 'application/pdf');

    // A single PDF and images are mutually exclusive.
    if (pdfFile) {
      if (fileArray.length > 1) {
        setError('Upload a single PDF on its own, or upload images (not both)');
        e.target.value = '';
        return;
      }
      if (!fitsUploadLimit([pdfFile.size])) {
        setError(
          `${pdfFile.name} is ${formatMegabytes(pdfFile.size)}, over the ${UPLOAD_LIMIT_LABEL} upload limit. ` +
            'Try a compressed PDF, photos of the pages, or paste the recipe text.'
        );
        e.target.value = '';
        return;
      }
      try {
        const base64Data = await convertToBase64(pdfFile);
        // Selecting a PDF replaces any previously chosen images.
        images.forEach(img => URL.revokeObjectURL(img.preview));
        setImages([]);
        setPdf({ file: pdfFile, data: base64Data });
      } catch (err) {
        console.error('Error processing PDF:', err);
        setError(`Failed to process ${pdfFile.name}`);
      }
      return;
    }

    if (fileArray.length > 5) {
      setError('Maximum 5 images allowed');
      e.target.value = '';
      return;
    }

    // All images go in one request, so the limit applies to their combined size.
    if (!fitsUploadLimit(fileArray.map(f => f.size))) {
      const total = fileArray.reduce((sum, f) => sum + f.size, 0);
      setError(
        `These images total ${formatMegabytes(total)}, over the ${UPLOAD_LIMIT_LABEL} upload limit. ` +
          'Choose fewer or smaller images.'
      );
      e.target.value = '';
      return;
    }

    const imageDataArray: ImageData[] = [];

    for (const file of fileArray) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        setError(`${file.name} is not an image or PDF file`);
        continue;
      }

      try {
        const preview = URL.createObjectURL(file);
        const base64Data = await convertToBase64(file);

        imageDataArray.push({
          file,
          preview,
          data: base64Data,
          mediaType: file.type,
        });
      } catch (err) {
        console.error('Error processing image:', err);
        setError(`Failed to process ${file.name}`);
      }
    }

    // Selecting images replaces any previously chosen PDF.
    setPdf(null);
    setImages(imageDataArray);
  };

  const handleRemoveImage = (index: number) => {
    const newImages = [...images];
    URL.revokeObjectURL(newImages[index].preview);
    newImages.splice(index, 1);
    setImages(newImages);

    if (newImages.length === 0 && fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemovePdf = () => {
    setPdf(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleExtractText = async () => {
    if (images.length === 0 && !pdf) {
      setError('Please select at least one image or a PDF');
      return;
    }

    const isPdf = !!pdf;
    const sourceLabel = isPdf ? 'PDF' : 'images';

    setIsExtracting(true);
    setError(null);
    setExtractedText('');

    try {
      const requestBody = isPdf
        ? { pdf: { data: pdf!.data, mediaType: 'application/pdf' } }
        : {
            images: images.map(img => ({
              data: img.data,
              mediaType: img.mediaType,
            })),
          };

      const response = await fetch('/api/recipes/extract-from-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      const data = await readJsonResponse(response);

      if (!response.ok) {
        throw new Error(data.error || `Failed to extract text from ${sourceLabel}`);
      }

      if (data.success && data.data.extractedText) {
        setExtractedText(data.data.extractedText);
      } else {
        throw new Error(`No text extracted from ${sourceLabel}`);
      }
    } catch (err) {
      console.error('Error extracting text:', err);
      setError(err instanceof Error ? err.message : `Failed to extract text from ${sourceLabel}. Please try again.`);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractFromUrl = async () => {
    if (!recipeUrl.trim()) {
      setError('Please enter a URL');
      return;
    }

    setIsExtracting(true);
    setError(null);
    setExtractedText('');

    try {
      const response = await fetch('/api/recipes/extract-from-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: recipeUrl.trim() }),
      });

      const data = await readJsonResponse(response);

      if (!response.ok) {
        throw new Error(data.error || 'Failed to extract recipe from URL');
      }

      if (data.success && data.data.extractedText) {
        setExtractedText(data.data.extractedText);
      } else {
        throw new Error('No recipe extracted from URL');
      }
    } catch (err) {
      console.error('Error extracting from URL:', err);
      setError(err instanceof Error ? err.message : 'Failed to extract recipe from URL. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const textToSubmit = inputMode === 'text' ? recipeText : extractedText;

    if (!textToSubmit.trim()) {
      if (inputMode === 'text') {
        setError('Please paste a recipe');
      } else if (inputMode === 'image') {
        setError('Please extract text from images first');
      } else {
        setError('Please extract recipe from URL first');
      }
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipeText: textToSubmit.trim() }),
      });

      const data = await readJsonResponse(response);

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create recipe');
      }

      if (data.success && data.data.slug) {
        // Clean up image previews
        images.forEach(img => URL.revokeObjectURL(img.preview));

        // Redirect to the new recipe page
        router.push(`/recipes/${data.data.slug}`);
      } else {
        throw new Error('Recipe created but no slug returned');
      }
    } catch (err) {
      console.error('Error creating recipe:', err);
      setError(err instanceof Error ? err.message : 'Failed to create recipe. Please try again.');
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    // Clean up image previews
    images.forEach(img => URL.revokeObjectURL(img.preview));
    router.push('/');
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      {/* Mode Toggle */}
      <div className={styles.modeToggle}>
        <button
          type="button"
          className={`${styles.modeButton} ${inputMode === 'text' ? styles.modeButtonActive : ''}`}
          onClick={() => handleModeChange('text')}
          disabled={isSubmitting || isExtracting}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          Paste Text
        </button>
        <button
          type="button"
          className={`${styles.modeButton} ${inputMode === 'image' ? styles.modeButtonActive : ''}`}
          onClick={() => handleModeChange('image')}
          disabled={isSubmitting || isExtracting}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            <circle cx="8.5" cy="8.5" r="1.5"></circle>
            <polyline points="21 15 16 10 5 21"></polyline>
          </svg>
          Upload Files
        </button>
        <button
          type="button"
          className={`${styles.modeButton} ${inputMode === 'url' ? styles.modeButtonActive : ''}`}
          onClick={() => handleModeChange('url')}
          disabled={isSubmitting || isExtracting}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
          </svg>
          Import from URL
        </button>
      </div>

      {/* Text Mode */}
      {inputMode === 'text' && (
        <div className={styles.formGroup}>
          <textarea
            id="recipeText"
            className={styles.textarea}
            placeholder="Paste your recipe here... Include title, ingredients, instructions, and any other details."
            value={recipeText}
            onChange={(e) => setRecipeText(e.target.value)}
            disabled={isSubmitting}
            rows={20}
          />
        </div>
      )}

      {/* Image Mode */}
      {inputMode === 'image' && (
        <>
          <div className={styles.imageUploadSection}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
              multiple
              onChange={handleFileSelect}
              className={styles.fileInput}
              id="recipeImages"
              disabled={isExtracting || isSubmitting}
            />
            <label htmlFor="recipeImages" className={styles.fileInputLabel}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
              <span>Choose Images or PDF</span>
              <span className={styles.fileInputHint}>JPG, PNG, GIF, WebP (max 5 images) or a single PDF, up to {UPLOAD_LIMIT_LABEL} in total</span>
            </label>
          </div>

          {/* PDF Preview */}
          {pdf && (
            <div className={styles.imagePreviews}>
              <div className={styles.pdfPreview}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                </svg>
                <button
                  type="button"
                  onClick={handleRemovePdf}
                  className={styles.removeImageButton}
                  disabled={isExtracting || isSubmitting}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
                <span className={styles.imageFileName}>{pdf.file.name}</span>
              </div>
            </div>
          )}

          {/* Image Previews */}
          {images.length > 0 && (
            <div className={styles.imagePreviews}>
              {images.map((img, index) => (
                <div key={index} className={styles.imagePreview}>
                  <img src={img.preview} alt={`Preview ${index + 1}`} />
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(index)}
                    className={styles.removeImageButton}
                    disabled={isExtracting || isSubmitting}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>
                  <span className={styles.imageFileName}>{img.file.name}</span>
                </div>
              ))}
            </div>
          )}

          {/* Extract Button */}
          {(images.length > 0 || pdf) && !extractedText && (
            <div className={styles.extractSection}>
              <button
                type="button"
                onClick={handleExtractText}
                className={styles.extractButton}
                disabled={isExtracting || isSubmitting}
              >
                {isExtracting ? (
                  <>
                    <svg className={styles.spinner} viewBox="0 0 24 24">
                      <circle
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                        strokeDasharray="32"
                        strokeDashoffset="32"
                      />
                    </svg>
                    Extracting Recipe...
                  </>
                ) : (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                    {pdf
                      ? 'Extract Recipe from PDF'
                      : `Extract Recipe from ${images.length} Image${images.length > 1 ? 's' : ''}`}
                  </>
                )}
              </button>
            </div>
          )}

          {/* Extracted Text Preview/Edit */}
          {extractedText && (
            <div className={styles.formGroup}>
              <label htmlFor="extractedText" className={styles.extractedLabel}>
                Extracted Recipe (you can edit before creating):
              </label>
              <textarea
                id="extractedText"
                className={styles.textarea}
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                disabled={isSubmitting}
                rows={20}
              />
            </div>
          )}
        </>
      )}

      {/* URL Mode */}
      {inputMode === 'url' && (
        <>
          <div className={styles.formGroup}>
            <input
              type="url"
              id="recipeUrl"
              className={styles.urlInput}
              placeholder="https://example.com/recipe-page"
              value={recipeUrl}
              onChange={(e) => setRecipeUrl(e.target.value)}
              disabled={isExtracting || isSubmitting}
            />
          </div>

          {/* Extract Button */}
          {recipeUrl.trim() && !extractedText && (
            <div className={styles.extractSection}>
              <button
                type="button"
                onClick={handleExtractFromUrl}
                className={styles.extractButton}
                disabled={isExtracting || isSubmitting}
              >
                {isExtracting ? (
                  <>
                    <svg className={styles.spinner} viewBox="0 0 24 24">
                      <circle
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                        strokeDasharray="32"
                        strokeDashoffset="32"
                      />
                    </svg>
                    Extracting Recipe from URL...
                  </>
                ) : (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    Extract Recipe from URL
                  </>
                )}
              </button>
            </div>
          )}

          {/* Extracted Text Preview/Edit */}
          {extractedText && (
            <div className={styles.formGroup}>
              <label htmlFor="extractedTextUrl" className={styles.extractedLabel}>
                Extracted Recipe (you can edit before creating):
              </label>
              <textarea
                id="extractedTextUrl"
                className={styles.textarea}
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                disabled={isSubmitting}
                rows={20}
              />
            </div>
          )}
        </>
      )}

      {/* Error Message */}
      {error && (
        <div className={styles.error}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>{error}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleCancel}
          className={styles.cancelButton}
          disabled={isSubmitting || isExtracting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={styles.submitButton}
          disabled={
            isSubmitting ||
            isExtracting ||
            (inputMode === 'text' && !recipeText.trim()) ||
            (inputMode === 'image' && !extractedText.trim()) ||
            (inputMode === 'url' && !extractedText.trim())
          }
        >
          {isSubmitting ? (
            <>
              <svg className={styles.spinner} viewBox="0 0 24 24">
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                  strokeDasharray="32"
                  strokeDashoffset="32"
                />
              </svg>
              Processing...
            </>
          ) : (
            'Create Recipe'
          )}
        </button>
      </div>
    </form>
  );
}
