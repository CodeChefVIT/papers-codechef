"use client";

import React from "react";
import { type IPaper } from "@/interface";
import Image from "next/image";
import { X, Eye, Download, Check, Loader2 } from "lucide-react";
import {
  extractBracketContent,
  extractWithoutBracketContent,
} from "@/lib/utils/string";
import {
  getSecureUrl,
  generateFileName,
  downloadFile,
} from "@/lib/utils/download";
import { Capsule } from "@/components/ui/capsule";
import { cn } from "@/lib/utils";
import PDFViewer from "@/components/newPdfViewer";
import { PaperProvider } from "@/context/PaperContext";
import PaperCountsLine from "@/components/PaperCountsLine";
import { sendPaperActivity } from "@/lib/utils/paper-counts";

interface CardProps {
  paper: IPaper;
  onSelect: (paper: IPaper, isSelected: boolean) => void;
  isSelected: boolean;
  isShow?: boolean;
}

const Card = ({ paper, onSelect, isSelected, isShow=true }: CardProps) => {
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const downloadInProgress = React.useRef(false);

  const paperContextValue = React.useMemo(
    () => ({
      paperId: paper._id,
      subject: paper.subject,
      exam: paper.exam,
      slot: paper.slot,
      year: paper.year,
    }),
    [paper._id, paper.subject, paper.exam, paper.slot, paper.year],
  );

  React.useEffect(() => {
    if (!previewOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [previewOpen]);

  const handleDownload = async (paper: IPaper) => {
    if (downloadInProgress.current) return;
    downloadInProgress.current = true;
    setIsDownloading(true);
    try {
      const downloaded = await downloadFile(getSecureUrl(paper.file_url), generateFileName(paper));
      if (downloaded) void sendPaperActivity("download", [paper._id]);
    } finally {
      downloadInProgress.current = false;
      setIsDownloading(false);
    }
  };

  const handleCheckboxChange = () => {
    onSelect(paper, !isSelected);
  };

  const paperLink = `/paper/${paper._id}`;

  return (
    <>
      <div
        onClick={(e) => {
  const target = e.target as HTMLElement;

  if (target.closest("button, input, svg")) return;

  window.open(paperLink, "_blank");
}}
        className={cn(
          "cursor-pointer overflow-hidden rounded-sm border-2 border-[#734DFF] bg-[#FFFFFF] font-play shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#EFEAFF] hover:shadow-md dark:border-[#36266D] dark:bg-[#171720] dark:shadow-none hover:dark:bg-[#262635]",
          isSelected && "-translate-y-0.5 bg-[#EFEAFF] shadow-md ring-2 ring-[#7480FF]"
        )}
      >
          <Image
            src={paper.thumbnail_url}
            alt={paper.subject}
            width={320}
            height={180}
            className="w-full object-cover p-4 pb-3 md:h-[250px]"
          />
          <div className="justify-center">
            <div className="flex flex-row items-center justify-between px-4 pb-2">
              <div className="text-md font-play font-medium">
                {extractBracketContent(paper.subject)}
              </div>
            </div>

            <div className="h-[1px] w-full bg-[#734DFF] dark:bg-[#36266D]" />

            <div className="space-y-2 p-4">
              <div className="font-play text-lg font-semibold">
                {extractWithoutBracketContent(paper.subject)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Capsule>{paper.exam}</Capsule>
                <Capsule>{paper.slot}</Capsule>
                <Capsule>{paper.year}</Capsule>
                <Capsule>{paper.semester}</Capsule>
                {paper.school && <Capsule>{paper.school}</Capsule>}
              </div>
              <PaperCountsLine
                paperId={paper._id}
                views={paper.views}
                downloads={paper.downloads}
                className="block"
              />
            </div>
          </div>

        <div className="flex justify-end gap-2 px-4 pb-2">
          <Eye
           className="cursor-pointer transition-all duration-200 ease-out hover:scale-110"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewOpen(true);
                void sendPaperActivity("view", [paper._id]);
              }}
            />

          <button
            type="button"
            disabled={isDownloading}
            aria-busy={isDownloading}
            aria-label={isDownloading ? "Downloading paper" : "Download paper"}
            title={isDownloading ? "Downloading paper…" : "Download paper"}
            onClick={(e) => {
              e.stopPropagation();
              void handleDownload(paper);
            }}
            className="cursor-pointer disabled:cursor-wait disabled:opacity-50"
          >
            {isDownloading ? <Loader2 size={20} className="animate-spin" /> : <Download size={20} />}
          </button>
        </div>
         
        <div className="flex items-center justify-between gap-2 px-4 pb-4 font-play">
          {isShow && <div className="flex items-center gap-2">
            <input
              checked={isSelected}
              onChange={(e) => {
                e.stopPropagation();
                handleCheckboxChange();
              }}
              onClick={(e) => e.stopPropagation()}
              className="h-5 w-5 accent-[#7480FF]"
              type="checkbox"
            />
            <p>Select</p>
          </div>}

          {paper.answer_key_included && (
            <div className="flex items-center gap-2 font-normal text-[#7480FF]">
              <Check color="#7480FF" />
              Answer Key
            </div>
          )}
        </div>
      </div>

      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-6 py-8"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative h-full w-full max-w-5xl"
          >
            <div
              className="relative mx-auto h-full max-w-[760px]"
            >
              <PaperProvider value={paperContextValue}>
              <button
                className="fixed right-4 top-4 z-[60] rounded-full border border-black/10 bg-white/95 p-2 text-black shadow-md transition hover:bg-white"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
              >
                <X size={18} />
              </button>
                <PDFViewer
                  url={getSecureUrl(paper.file_url)}
                  name={generateFileName(paper).replace(/\.[^.]+$/, "")}
                  className="h-full overflow-hidden"
                  height="100%"
                  hideControls={true}
                  backgroundColor="transparent"
                  hideScrollbar={true}
                />
              </PaperProvider>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Card;
