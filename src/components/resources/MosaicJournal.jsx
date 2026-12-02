import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import Magazine, { loadPdfjs } from './Magazine';

export default function MosaicJournal({
  src,
  title = 'The Mosaic Journal',
  description = 'Beautiful prose, poetry, art & film from students. Happy reading (and swiping)!',
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && !document.fullscreenElement && setOpen(false);
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <div className="w-full max-w-[776px] mx-auto rounded-[20px] bg-[#F3ECDF] shadow-md p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-5 sm:gap-8">
        <button onClick={() => setOpen(true)} aria-label={`Open ${title}`} className="group shrink-0 w-32 sm:w-40 [perspective:1200px]">
          <Cover src={src} />
        </button>
        <div className="text-center sm:text-left">
          <h3 className="font-bold text-base sm:text-lg leading-tight">{title}</h3>
          <p className="mt-1 sm:mt-2 text-[13px] sm:text-base leading-snug text-gray-900">{description}</p>
          <button
            onClick={() => setOpen(true)}
            className="mt-3 sm:mt-4 text-white text-xs sm:text-sm font-bold px-3 py-1 sm:px-5 sm:py-2 rounded-[13px] shadow-md bg-[#A43522] transition hover:-translate-y-0.5 hover:brightness-90"
          >
            read the magazine →
          </button>
        </div>
      </div>

      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[1000] flex flex-col h-dvh bg-[#2b1d1a] text-white">
          <div className="flex items-center justify-between px-4 py-2">
            <span className="font-bold sm:text-lg">{title}</span>
            <button onClick={() => setOpen(false)} autoFocus aria-label="Close" className="w-10 h-10 grid place-items-center rounded-full hover:bg-white/10">
              <Icon icon="ph:x-bold" className="w-6 h-6" />
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <Magazine src={src} />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/** Page 1 of the PDF, drawn as the cover thumbnail. */
function Cover({ src }) {
  const ref = useRef();
  useEffect(() => {
    let task;
    loadPdfjs()
      .then(async (pdfjs) => {
        task = pdfjs.getDocument({ url: src });
        const page = await (await task.promise).getPage(1);
        const vp = page.getViewport({ scale: 440 / page.getViewport({ scale: 1 }).width });
        Object.assign(ref.current, { width: vp.width, height: vp.height });
        await page.render({ canvasContext: ref.current.getContext('2d'), viewport: vp }).promise;
      })
      .catch(() => {})
      .finally(() => task?.destroy());
    return () => task?.destroy();
  }, [src]);

  return (
    <canvas
      ref={ref}
      width={210}
      height={297}
      className="block w-full h-auto bg-[#EAE6DB] shadow-xl origin-left transition-transform duration-500 group-hover:[transform:rotateY(-14deg)]"
    />
  );
}