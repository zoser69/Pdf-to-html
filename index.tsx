import React, { useState, useRef, useCallback, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import * as pdfjsLib from 'https://esm.sh/pdfjs-dist@4.5.136/build/pdf.mjs';
import { GoogleGenAI, Type, GenerateContentParameters } from "@google/genai";
import Tesseract from 'tesseract.js';

// Configure the worker for pdf.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://esm.sh/pdfjs-dist@4.5.136/build/pdf.worker.mjs`;

type AppState = 'upload' | 'processing' | 'results' | 'apiKeyError';

/**
 * Helper to run async tasks with limited concurrency.
 * This prevents overwhelming the browser when processing many items (e.g., PDF pages).
 * @param concurrency The maximum number of tasks to run in parallel.
 * @param items The array of items to process.
 * @param task The async function to apply to each item.
 * @returns A promise that resolves to an array of results in the same order as the input items.
 */
async function runWithConcurrency<T, R>(
  concurrency: number,
  items: T[],
  task: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: Array<R | undefined> = new Array(items.length);
  // The .entries() iterator is shared across all workers.
  // Each worker will pull the next available item until the iterator is exhausted.
  const taskIterator = items.entries();

  async function worker(): Promise<void> {
    for (const [index, item] of taskIterator) {
      results[index] = await task(item, index);
    }
  }

  const workerPromises = Array(concurrency).fill(null).map(worker);
  await Promise.all(workerPromises);
  // Type assertion is safe here because we ensure all tasks complete or an error is thrown.
  return results as R[];
}


/**
 * Creates a full, standalone HTML document with embedded theme-switching logic.
 * @param title The document title.
 * @param bodyContent The HTML content for the body.
 * @returns A string containing the full HTML document.
 */
const createFullHtml = (title: string, bodyContent: string): string => {
    // This function now contains the robust, handcrafted CSS and JS for themes.
    return `
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;700&display=swap" rel="stylesheet">
    <style>
        :root {
            /* Light Theme (Default) */
            --bg-color: #ffffff;
            --text-color: #1f2937;
            --link-color: #3b82f6;
            --heading-color: #111827;
            --border-color: #e5e7eb;
            --sepia-bg-color: #f4e9d8;
            --sepia-text-color: #5d4037;
            
            /* Shared */
            font-family: 'Noto Kufi Arabic', 'Segoe UI', sans-serif;
            line-height: 1.8;
            font-size: 18px;
        }

        html {
            scroll-behavior: smooth;
        }

        body[data-theme="dark"] {
            --bg-color: #000000;
            --text-color: #e5e7eb;
            --link-color: #60a5fa;
            --heading-color: #f9fafb;
            --border-color: #374151;
        }
        
        body[data-theme="sepia"] {
            --bg-color: var(--sepia-bg-color);
            --text-color: var(--sepia-text-color);
            --link-color: #8d6e63;
            --heading-color: #4e342e;
            --border-color: #d7ccc8;
        }
        
        body {
            background-color: var(--bg-color);
            color: var(--text-color);
            margin: 0;
            padding: 2rem;
            transition: background-color 0.3s, color 0.3s;
            text-align: right;
        }

        .theme-switcher {
            position: fixed;
            top: 10px;
            left: 10px;
            background: rgba(128, 128, 128, 0.2);
            padding: 5px;
            border-radius: 20px;
            display: flex;
            gap: 5px;
            z-index: 9999;
            direction: ltr;
        }
        
        .theme-switcher button {
            border: 2px solid transparent;
            background-color: #f0f0f0;
            color: #333;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 16px;
            font-weight: bold;
            display: flex;
            justify-content: center;
            align-items: center;
            transition: all 0.2s;
        }
        
        .theme-switcher button.active {
            border-color: var(--link-color);
        }

        #light-btn { background-color: #fff; }
        #dark-btn { background-color: #222; color: #fff; }
        #sepia-btn { background-color: var(--sepia-bg-color); color: var(--sepia-text-color); }
        
        main {
            max-width: 800px;
            margin: 2rem auto;
        }
        
        h1, h2, h3, h4, h5, h6 {
            color: var(--heading-color);
            line-height: 1.4;
            font-weight: 700;
        }

        p, li {
            margin-bottom: 1.5rem;
        }

        main > :not(:last-child) {
            padding-bottom: 1rem;
            border-bottom: 1px solid var(--border-color);
        }
        
        a {
            color: var(--link-color);
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }

        /* Footnote Styles */
        sup {
            line-height: 0;
            vertical-align: super;
        }
        sup a {
            text-decoration: none;
            font-size: 0.8em;
        }
        .footnotes {
            margin-top: 3rem;
            padding-top: 1.5rem;
            border-top: 2px solid var(--border-color);
            font-size: 0.9em;
        }
        .footnotes ol {
            padding-right: 20px;
            list-style-position: inside;
        }
        .footnotes li {
            margin-bottom: 0.75rem;
        }
        .footnotes li:target {
             background-color: rgba(60, 130, 246, 0.1);
        }
        body[data-theme='dark'] .footnotes li:target {
            background-color: #374151;
        }
         body[data-theme='sepia'] .footnotes li:target {
            background-color: #d7ccc8;
        }
        .footnote-back-link {
            display: inline-block;
            margin-right: 5px;
            text-decoration: none;
        }

        @media print {
            .theme-switcher {
                display: none !important;
            }
            body {
                font-size: 12pt;
                padding: 1in;
                margin: 0;
            }
            main {
                max-width: 100%;
                margin: 0;
                padding: 0;
                border: none !important;
                box-shadow: none !important;
            }
            a {
                text-decoration: underline !important;
            }
            .footnote-back-link {
                display: none !important;
            }
        }
    </style>
</head>
<body>
    <div class="theme-switcher">
        <button id="light-btn" title="الوضع الفاتح">☀️</button>
        <button id="dark-btn" title="الوضع الداكن">🌙</button>
        <button id="sepia-btn" title="الوضع الأصفر">📖</button>
    </div>
    <main>
        ${bodyContent}
    </main>

    <script>
        (function() {
            // --- Theme Switcher Logic ---
            const body = document.body;
            const lightBtn = document.getElementById('light-btn');
            const darkBtn = document.getElementById('dark-btn');
            const sepiaBtn = document.getElementById('sepia-btn');
            const buttons = [lightBtn, darkBtn, sepiaBtn];

            function setTheme(theme) {
                if (!theme) return;
                body.setAttribute('data-theme', theme);
                localStorage.setItem('theme', theme);
                
                buttons.forEach(btn => btn.classList.remove('active'));
                
                const activeBtn = document.getElementById(theme + '-btn');
                if (activeBtn) {
                    activeBtn.classList.add('active');
                }
            }

            lightBtn.addEventListener('click', () => setTheme('light'));
            darkBtn.addEventListener('click', () => setTheme('dark'));
            sepiaBtn.addEventListener('click', () => setTheme('sepia'));

            const savedTheme = localStorage.getItem('theme') || 'light';
            setTheme(savedTheme);

            // --- Print Cleanup Logic ---
            // This script removes the document title just before printing to prevent
            // the browser from adding it to the PDF header, then restores it after.
            const originalTitle = document.title;
            window.addEventListener('beforeprint', () => {
                document.title = '';
            });
            window.addEventListener('afterprint', () => {
                document.title = originalTitle;
            });
        })();
    </script>
</body>
</html>
    `;
};

/**
 * Calls the Gemini API with a built-in retry mechanism.
 * Fails fast on authentication errors.
 * @param ai The GoogleGenAI instance.
 * @param params The parameters for the generateContent call.
 * @param onRetry A callback function that is called when a retry is attempted.
 * @param maxRetries The maximum number of retry attempts.
 * @returns A promise that resolves to the parsed JSON response.
 */
async function generateContentWithRetry(
    ai: GoogleGenAI,
    params: GenerateContentParameters,
    onRetry: (attempt: number, error: Error) => void,
    maxRetries: number = 3
): Promise<any> { // returns parsed JSON
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const response = await ai.models.generateContent(params);
            // Clean up potential markdown code fences before parsing
            const cleanedText = response.text.trim().replace(/^```json\s*/, '').replace(/\s*```$/, '');
            if (!cleanedText) throw new Error("AI returned an empty or invalid response.");
            return JSON.parse(cleanedText); // This can also throw a SyntaxError
        } catch (e) {
            lastError = e instanceof Error ? e : new Error(String(e));

            const errorMessage = lastError.message.toLowerCase();
            if (errorMessage.includes('api key not valid') || errorMessage.includes('api_key_invalid')) {
                throw lastError; // Fail fast on API key errors, do not retry.
            }

            if (attempt < maxRetries) {
                onRetry(attempt, lastError);
                const delay = Math.pow(2, attempt) * 1000; // e.g., 2s, 4s, 8s
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    }
    // If all retries fail, throw the last captured error
    throw new Error(`AI generation failed after ${maxRetries} attempts. Last error: ${lastError?.message}`);
}


const App = () => {
    const [apiKey, setApiKey] = useState<string>(process.env.API_KEY || '');
    const [appState, setAppState] = useState<AppState>('upload');
    const [statusText, setStatusText] = useState('');
    const [ocrProgress, setOcrProgress] = useState(0);
    const [aiProgress, setAiProgress] = useState(0);
    const [ocrStatusText, setOcrStatusText] = useState('');
    const [aiStatusText, setAiStatusText] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [originalFileUrl, setOriginalFileUrl] = useState<string | null>(null);
    const [htmlOutput, setHtmlOutput] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [tempApiKey, setTempApiKey] = useState('');
    
    const previewRef = useRef<HTMLIFrameElement>(null);
    const processedPagesRef = useRef(0);
    const schedulerRef = useRef<Tesseract.Scheduler | null>(null);
    
    useEffect(() => {
        return () => {
            if (originalFileUrl) {
                URL.revokeObjectURL(originalFileUrl);
            }
        };
    }, [originalFileUrl]);

    const resetState = useCallback(() => {
        setAppState('upload');
        setOcrProgress(0);
        setAiProgress(0);
        setOcrStatusText('');
        setAiStatusText('');
        setStatusText('');
        setError(null);
        setFile(null);
        setHtmlOutput(null);
        if (originalFileUrl) {
            URL.revokeObjectURL(originalFileUrl);
        }
        setOriginalFileUrl(null);
    }, [originalFileUrl]);

    const createSystemInstruction = useCallback((): string => {
        return `
أنت خبير في ترميم النصوص العربية المستخرجة من مستندات عبر تقنية التعرف الضوئي على الحروف (OCR). مهمتك الوحيدة هي إعادة بناء النص الأصلي بأعلى دقة ممكنة، مع تصحيح الأخطاء الإملائية الناتجة عن عملية المسح الضوئي فقط.

**القواعد الصارمة:**
1.  **التركيز على التصحيح الإملائي فقط:** وظيفتك هي تخمين الكلمة الأصلية التي كانت في المستند عندما ينتج عن الـ OCR خطأ إملائي واضح (مثل الحروف الملتصقة بشكل خاطئ، أو النقاط المفقودة). مثال: إذا كان النص "ا|كتاب" يجب أن تصححه إلى "الكتاب".
2.  **ممنوع تغيير الكلمات الصحيحة:** لا تقم أبدًا باستبدال كلمة صحيحة بمرادف لها أو بكلمة أخرى، حتى لو كنت تعتقد أنها تحسن الجملة. هدفك هو الأمانة الكاملة للنص الأصلي.
3.  **ممنوع إعادة الصياغة أو التلخيص:** لا تغير ترتيب الجمل، لا تعيد صياغتها، ولا تلخص أي محتوى. قم بإعادة بناء النص كما كان تمامًا.
4.  **الدقة في الأرقام والتواريخ:** كن حذرًا للغاية مع الأرقام والتواريخ. إذا كان النص غير واضح، فاستخدم السياق لتحديد الشكل الأصلي بدقة. على سبيل المثال، إذا كان الـ OCR قد أخطأ وقرأ "القرن الرابع" بينما السياق يشير بوضوح إلى "القرن الرابع عشر"، فإن مهمتك هي تصحيحها إلى "القرن الرابع عشر". هذا تصحيح لخطأ قراءة، وليس تغييرًا للمعنى.

**المهمة:**
حول النص الخام الذي سأقدمه لك إلى بيانات JSON منظمة. طبق القواعد الصارمة المذكورة أعلاه على المحتوى النصي.
نظم النص الأساسي إلى بنية HTML دلالية باستخدام وسوم مثل \`<h2>\`, \`<p>\`, \`<ul>\`, \`<strong>\`. ضع هذا المحتوى المنسق في حقل \`main_content\`.
ابحث عن علامات الهوامش في النص (مثل ¹, [2], (3)) والنص المرافق لها. في مكان علامة الهامش في النص الأساسي (داخل \`main_content\`), استبدلها بعلامة مميزة فريدة: \`{{FOOTNOTE_REF_ID}}\` حيث ID هو رقم الهامش المحلي.
استخرج نص كل هامش وضعه في كائن ضمن مصفوفة \`footnotes\`.

**المخرجات المطلوبة (JSON):**
*   \`document_title\`: استنتج العنوان الرئيسي للمستند.
*   \`main_content\`: المحتوى الأساسي بعد تصحيح أخطاء الـ OCR الإملائية فقط، ومنظم بوسوم HTML. يجب أن يحتوي هذا الحقل على علامات الهوامش المميزة (\`{{FOOTNOTE_REF_ID}}\`) في أماكنها.
*   \`footnotes\`: قائمة بالهوامش السفلية كما هي في النص الأصلي. كل هامش يجب أن يحتوي على \`id\` (رقم الهامش المحلي) و \`text\`.

تذكر: أنت مرمم نصوص، ولست محررًا. الدقة والأمانة للنص الأصلي هي أولويتك القصوى.
`;
    }, []);

    const startProcessing = useCallback(async (fileToProcess: File, key: string) => {
        if (!key) {
            setError("الرجاء إدخال مفتاح Google AI API أولاً للمتابعة.");
            setAppState('upload');
            return;
        }

        setFile(fileToProcess);
        setAppState('processing');
        setStatusText("جاري تحليل الملف...");
        setOcrProgress(0);
        setAiProgress(0);
        setOcrStatusText('');
        setAiStatusText('في الانتظار...');
        setError(null);
        setHtmlOutput(null);
        processedPagesRef.current = 0;
        setOriginalFileUrl(URL.createObjectURL(fileToProcess));

        let scheduler: Tesseract.Scheduler | null = null;
        let overallSuccess = true;

        try {
            // === PHASE 1: Initialization ===
            setOcrStatusText("جاري تهيئة المكونات...");
            const ai = new GoogleGenAI({ apiKey: key });

            scheduler = Tesseract.createScheduler();
            const workerCount = navigator.hardwareConcurrency || 8;
            const workerPromises = Array(workerCount).fill(null).map(async () => {
                const worker = await Tesseract.createWorker('eng+ara');
                scheduler!.addWorker(worker);
            });
            await Promise.all(workerPromises);

            const arrayBuffer = await fileToProcess.arrayBuffer();
            const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
            const totalPages = pdf.numPages;
            if (totalPages === 0) throw new Error("المستند فارغ أو لا يمكن قراءته.");
            
            // === PHASE 2: OCR All Pages with a Dynamic Queue ===
            setOcrStatusText(`جاري التعرف الضوئي على ${totalPages} صفحة...`);
            const allPageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

            const ocrPageTask = async (pageNum: number): Promise<string> => {
                const page = await pdf.getPage(pageNum);
                // Increased scale to 4.0 for a much higher resolution image, significantly improving OCR accuracy for complex scripts.
                const viewport = page.getViewport({ scale: 4.0 });
                const canvas = document.createElement('canvas');
                // Disabled alpha channel for a minor performance boost and to ensure an opaque image.
                const context = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
                if (!context) throw new Error(`Could not get canvas context for page ${pageNum}`);
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                
                // Render the page with an explicit white background to avoid transparency issues with OCR.
                await page.render({ 
                    canvasContext: context, 
                    viewport: viewport,
                    backgroundColor: 'rgb(255,255,255)',
                }).promise;
                
                const result = await scheduler!.addJob('recognize', canvas);
                page.cleanup();
                canvas.width = 1; canvas.height = 1; // Help garbage collection

                processedPagesRef.current++;
                setOcrProgress((processedPagesRef.current / totalPages) * 100);
                setOcrStatusText(`جاري التعرف الضوئي: ${processedPagesRef.current}/${totalPages} صفحة`);

                return result.data.text;
            };

            // Use all available workers to process the flat list of pages for maximum efficiency.
            const ocrResultsPerPage = await runWithConcurrency(workerCount, allPageNumbers, ocrPageTask);

            setOcrProgress(100);
            setOcrStatusText(`اكتمل التعرف الضوئي.`);
            
            // Re-chunk the OCR results for the AI processing phase.
            const PAGES_PER_CHUNK = 10;
            const allRawOcrChunks: string[] = [];
            for (let i = 0; i < totalPages; i += PAGES_PER_CHUNK) {
                const chunkContent = ocrResultsPerPage.slice(i, i + PAGES_PER_CHUNK);
                allRawOcrChunks.push(chunkContent.join("\n\n--- نهاية الصفحة ---\n\n"));
            }

            // === PHASE 3: Parallel AI Processing ===
            setAiStatusText('بدء التنسيق المتوازي...');
            
            const schema = {
                type: Type.OBJECT,
                properties: {
                    document_title: {
                        type: Type.STRING,
                        description: "العنوان الرئيسي المستنتج للمستند.",
                    },
                    main_content: {
                        type: Type.STRING,
                        description: "المحتوى الأساسي للمستند مُنسقًا بـ HTML. يجب أن يتضمن وسوم <p> و <h2> و <strong> والعلامات المميزة للهوامش السفلية مثل {{FOOTNOTE_REF_1}}."
                    },
                    footnotes: {
                        type: Type.ARRAY,
                        description: "قائمة بالهوامش السفلية الموجودة في هذا الجزء من النص.",
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                id: {
                                    type: Type.STRING,
                                    description: "الرقم التسلسلي للهامش، بدءًا من 1 لهذا الجزء."
                                },
                                text: {
                                    type: Type.STRING,
                                    description: "النص الكامل للهامش السفلي."
                                },
                            },
                            required: ['id', 'text'],
                        }
                    }
                },
                required: ['document_title', 'main_content', 'footnotes'],
            };
            
            const systemInstruction = createSystemInstruction();
            const aiTasks = allRawOcrChunks.map((chunkText, index) => {
                if (!chunkText || !chunkText.trim()) return Promise.resolve({ error: new Error("Empty chunk"), chunkIndex: index });
                
                return generateContentWithRetry(
                    ai,
                    {
                        model: 'gemini-2.5-flash',
                        contents: chunkText,
                        config: { systemInstruction, responseMimeType: 'application/json', responseSchema: schema },
                    },
                    (attempt, error) => {
                        console.warn(`AI attempt ${attempt} failed for chunk ${index + 1}. Retrying...`, error.message);
                    }
                ).catch(e => ({ error: e, chunkIndex: index }));
            });

            const AI_CONCURRENCY = 8;
            let processedAiChunks = 0;
            const totalAiTasks = aiTasks.length;
            
            const aiTaskWithProgress = async (task: Promise<any>, index: number) => {
                const result = await task;
                processedAiChunks++;
                setAiProgress((processedAiChunks / totalAiTasks) * 100);
                setAiStatusText(`(الجزء ${processedAiChunks}/${totalAiTasks}) اكتمل التنسيق...`);
                return result;
            };

            const aiResults = await runWithConcurrency(AI_CONCURRENCY, aiTasks, aiTaskWithProgress);

            // === PHASE 4: Aggregation and Post-processing ===
            setAiStatusText('جاري تجميع النتائج...');
            
            let documentTitle = fileToProcess.name.replace(/\.pdf$/i, '');
            let mainContentParts: string[] = [];
            let allFootnotes: { id: string; text: string }[] = [];
            let globalFootnoteCounter = 0;
            
            const firstGoodResult = aiResults.find(r => r && !r.error && r.document_title);
            if (firstGoodResult) {
                documentTitle = firstGoodResult.document_title;
            }

            aiResults.forEach((result, index) => {
                if (!result || result.error) {
                    overallSuccess = false;
                    console.error(`Failed to process chunk ${index + 1}:`, result?.error);
                    const errorMessage = result?.error instanceof Error ? result.error.message : 'Unknown error';
                     const errorHtml = `<div style="padding: 1rem; border: 2px solid #EF4444; background-color: #FEE2E2; color: #991B1B; border-radius: 8px; margin: 1rem 0;">
                        <h4 style="margin-top:0; color: #7F1D1D;">فشل في معالجة الجزء ${index + 1}</h4>
                        <p style="margin-bottom:0;">لم نتمكن من تنسيق هذا الجزء من المستند. تم تخطي هذا الجزء.</p>
                        <p style="font-size: 0.8em; margin-top: 0.5rem; color: #B91C1C; text-align: left; direction: ltr; font-family: monospace;">${errorMessage}</p>
                    </div>`;
                    mainContentParts.push(errorHtml);
                    return;
                }

                let currentContent = result.main_content || '';
                const currentFootnotes = (result.footnotes && Array.isArray(result.footnotes)) 
                    ? result.footnotes.filter(f => f && f.id && f.text) 
                    : [];

                if (currentFootnotes.length > 0) {
                    const localToGlobalIdMap = new Map<number, number>();
                    
                    currentFootnotes.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));

                    currentFootnotes.forEach(note => {
                        const localId = parseInt(note.id, 10);
                        if (isNaN(localId)) return;
                        
                        globalFootnoteCounter++;
                        localToGlobalIdMap.set(localId, globalFootnoteCounter);
                        allFootnotes.push({ id: String(globalFootnoteCounter), text: note.text });
                    });
                    
                    currentContent = currentContent.replace(
                        /\{\{FOOTNOTE_REF_(\d+)\}\}/g,
                        (match, localIdStr) => {
                            const localId = parseInt(localIdStr, 10);
                            const globalId = localToGlobalIdMap.get(localId);
                            if (globalId) {
                                return `<sup id="fnref${globalId}"><a href="#fn${globalId}" aria-label="الحاشية ${globalId}">${globalId}</a></sup>`;
                            }
                            console.warn(`Could not find global ID for local footnote ref ${localId} in chunk ${index + 1}. Removing placeholder.`);
                            return ''; // Return empty string if mapping fails
                        }
                    );
                }
                mainContentParts.push(currentContent);
            });

            // === PHASE 5: Finalization ===
            setAiStatusText(overallSuccess ? 'اكتمل التنسيق بنجاح!' : 'اكتمل التنسيق مع وجود أخطاء.');
            
            if (scheduler) {
                await scheduler.terminate();
                scheduler = null;
            }

            let combinedHtmlContent = mainContentParts.join('\n');
            if (allFootnotes.length > 0) {
                let footnotesHtml = '<section class="footnotes"><h2>الهوامش</h2><ol>';
                allFootnotes
                    .forEach(note => {
                        footnotesHtml += `<li id="fn${note.id}">${note.text} <a href="#fnref${note.id}" class="footnote-back-link" aria-label="العودة للنص">↩</a></li>`;
                    });
                footnotesHtml += '</ol></section>';
                combinedHtmlContent += '\n' + footnotesHtml;
            }

            const fullHtml = createFullHtml(documentTitle, combinedHtmlContent);
            
            setHtmlOutput(fullHtml);
            setStatusText(overallSuccess ? "اكتملت المعالجة بنجاح!" : "اكتملت المعالجة مع وجود أخطاء في بعض الأجزاء.");
            setAppState('results');

        } catch (err) {
            console.error("Critical processing error:", err);
            
            const isApiKeyError = err instanceof Error && (
                err.message.toLowerCase().includes('api key not valid') ||
                err.message.toLowerCase().includes('api_key_invalid')
            );

            if (isApiKeyError) {
                schedulerRef.current = scheduler; // Keep scheduler alive for retry
                setAppState('apiKeyError');
                setError("فشل التحقق من مفتاح API. قد يكون غير صالح أو منتهي الصلاحية.");
                return;
            }

            if (scheduler) {
                await scheduler.terminate();
            }
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(`حدث خطأ فادح أثناء المعالجة: ${errorMessage}. الرجاء المحاولة مرة أخرى.`);
            setAppState('results');
        }
    }, [createSystemInstruction]);

    const handleDownloadHtml = useCallback(() => {
        if (!htmlOutput || !file) return;
        const blob = new Blob([htmlOutput], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const fileNameWithoutExt = file.name.split('.').slice(0, -1).join('.') || 'document';
        a.download = `${fileNameWithoutExt}.html`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, [htmlOutput, file]);

    const handlePrintToPdf = useCallback(() => {
        if (!previewRef.current?.contentWindow) return;
        
        previewRef.current.contentWindow.focus();
        previewRef.current.contentWindow.print();
    }, []);

    const handleCopyText = useCallback(() => {
        if (previewRef.current?.contentWindow?.document?.body) {
            const textToCopy = previewRef.current.contentWindow.document.body.innerText;
            navigator.clipboard.writeText(textToCopy).then(() => {
                alert('تم نسخ النص بنجاح!');
            }).catch(err => {
                console.error('Failed to copy text: ', err);
                alert('فشل نسخ النص.');
            });
        }
    }, []);
    
    const handleFileChange = useCallback((files: FileList | null) => {
        if (appState === 'processing' || !files || files.length === 0) return;

        if (!apiKey) {
            setError('الرجاء إدخال مفتاح API الخاص بك أولاً للمتابعة');
            setTimeout(() => setError(null), 5000);
            return;
        }

        const selectedFile = files[0];
        if (selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf')) {
            startProcessing(selectedFile, apiKey);
        } else {
            setError('الرجاء اختيار ملف PDF فقط.');
            setTimeout(() => setError(null), 5000);
        }
    }, [appState, startProcessing, apiKey]);

    const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (appState !== 'processing' && apiKey) setIsDragging(true);
    };
    
    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        if (appState !== 'processing' && apiKey) {
             handleFileChange(e.dataTransfer.files);
        }
    };

    const handleRetryWithNewKey = useCallback(async () => {
        if (!tempApiKey) {
            setError("الرجاء إدخال مفتاح API جديد للمتابعة.");
            setTimeout(() => setError("فشل التحقق من مفتاح API. قد يكون غير صالح أو منتهي الصلاحية."), 3000);
            return;
        }
        setError(null);
        setApiKey(tempApiKey);

        if (file) {
            if (schedulerRef.current) {
                await schedulerRef.current.terminate();
                schedulerRef.current = null;
            }
            startProcessing(file, tempApiKey);
        }
        setTempApiKey('');

    }, [file, startProcessing, tempApiKey]);

    const handleRetryWithSameKey = useCallback(async () => {
        if (file) {
            if (schedulerRef.current) {
                await schedulerRef.current.terminate();
                schedulerRef.current = null;
            }
            startProcessing(file, apiKey);
        }
    }, [apiKey, file, startProcessing]);
    
    const handleCancelRetry = useCallback(async () => {
        if (schedulerRef.current) {
            await schedulerRef.current.terminate();
            schedulerRef.current = null;
        }
        resetState();
    }, [resetState]);

    const renderUploadForm = () => (
        <div>
            <div className="api-key-section">
                <label htmlFor="api-key-input">مفتاح Google AI API</label>
                <div className="input-wrapper">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                    </svg>
                    <input
                        id="api-key-input"
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="أدخل مفتاحك هنا..."
                        dir="ltr"
                    />
                </div>
            </div>
            <div 
                className={`upload-section ${isDragging ? 'drag-over' : ''} ${!apiKey ? 'disabled' : ''}`}
                onClick={() => !apiKey ? null : document.getElementById('file-input')?.click()}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragEnter}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
            >
                <input 
                    type="file" 
                    id="file-input" 
                    accept="application/pdf,.pdf" 
                    style={{ display: 'none' }} 
                    disabled={!apiKey}
                    onChange={(e) => {
                        handleFileChange(e.target.files);
                        (e.target as HTMLInputElement).value = '';
                    }}
                />
                <svg className="upload-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
                </svg>
                <p className="upload-text">اسحب وأفلت ملف PDF هنا أو انقر للاختيار</p>
                <p className="upload-hint">
                    {!apiKey
                        ? 'الرجاء إدخال مفتاح API الخاص بك أولاً للمتابعة'
                        : 'سيتم تحويل ملفك إلى مستند HTML منسق وذكي'}
                </p>
            </div>
            {error && <p className="error-message">{error}</p>}
        </div>
    );

    const renderStatusScreen = () => (
        <div className="status-section">
            <h2 style={{ marginBottom: '2rem' }}>{file?.name}</h2>
            
            {appState === 'processing' && (
                <>
                    <div className="status-group">
                        <label>1. التعرف الضوئي على الحروف (OCR)</label>
                        <div className="progress-bar-container">
                            <div className="progress-bar" style={{ width: `${ocrProgress}%` }}></div>
                        </div>
                        <p className="status-text">{ocrStatusText}</p>
                    </div>
                    
                    <div className="status-group">
                        <label>2. التنسيق بواسطة الذكاء الاصطناعي</label>
                        <div className="progress-bar-container">
                            <div className="progress-bar" style={{ width: `${aiProgress}%` }}></div>
                        </div>
                        <p className="status-text">{aiStatusText}</p>
                    </div>
                </>
            )}

            {appState === 'results' && (
                <div className="results-view">
                    {error ? (
                        <p className="error-message">{error}</p>
                    ) : (
                        <>
                            <h3>{statusText}</h3>
                            <p>تم تحويل ملفك. يمكنك معاينته أدناه أو تصديره بالصيغة التي تفضلها.</p>
                            <div className="results-preview">
                                <iframe 
                                    ref={previewRef}
                                    srcDoc={htmlOutput ?? ""} 
                                    title="معاينة المستند" 
                                    sandbox="allow-scripts allow-storage-access-by-user-activation allow-same-origin allow-modals"
                                />
                            </div>
                        </>
                    )}
                     <div className="button-group">
                        {!error && htmlOutput && (
                             <>
                                <button onClick={handlePrintToPdf} className="btn">🖨️ حفظ كـ PDF</button>
                                <button onClick={handleDownloadHtml} className="btn btn-secondary">📄 تحميل HTML</button>
                                <button onClick={handleCopyText} className="btn btn-secondary">نسخ النص</button>
                             </>
                        )}
                        {originalFileUrl && file && (
                             <a href={originalFileUrl} download={file.name} className="btn btn-secondary">
                                تحميل الملف الأصلي
                            </a>
                        )}
                        <button onClick={resetState} className="btn btn-tertiary">البدء من جديد</button>
                    </div>
                </div>
            )}
        </div>
    );
    
    const renderApiKeyErrorScreen = () => (
        <div className="api-key-error-section">
            <h3>خطأ في مفتاح API</h3>
            {error && <p className="error-message" style={{marginBottom: '1.5rem'}}>{error}</p>}
            <p>يمكنك إدخال مفتاح جديد والمحاولة مرة أخرى، أو إعادة المحاولة بنفس المفتاح.</p>
            
            <div className="api-key-section">
                <label htmlFor="new-api-key-input">مفتاح API الجديد (اختياري)</label>
                <div className="input-wrapper">
                     <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                    </svg>
                    <input
                        id="new-api-key-input"
                        type="password"
                        value={tempApiKey}
                        onChange={(e) => setTempApiKey(e.target.value)}
                        placeholder="أدخل مفتاحك الجديد هنا..."
                        dir="ltr"
                    />
                </div>
            </div>
            
            <div className="button-group">
                <button onClick={handleRetryWithNewKey} className="btn" disabled={!tempApiKey}>إعادة المحاولة بالمفتاح الجديد</button>
                <button onClick={handleRetryWithSameKey} className="btn btn-secondary">إعادة المحاولة بنفس المفتاح</button>
                <button onClick={handleCancelRetry} className="btn btn-tertiary">إلغاء والبدء من جديد</button>
            </div>
        </div>
    );
    
    const renderContent = () => {
        switch (appState) {
            case 'upload':
                return renderUploadForm();
            case 'processing':
            case 'results':
                return renderStatusScreen();
            case 'apiKeyError':
                return renderApiKeyErrorScreen();
            default:
                return renderUploadForm();
        }
    };

    return (
        <main className="container">
            <h1>محول PDF الذكي</h1>
            {renderContent()}
        </main>
    );
};

const container = document.getElementById('root');
if (container) {
    const root = createRoot(container);
    root.render(<App />);
}