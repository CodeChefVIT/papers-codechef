"use client";

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import {
  type ReadonlyURLSearchParams,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { type IPaper, type Filters } from "@/interface";
import posthog from "posthog-js";
import JSZip from "jszip";
import { toast } from "react-hot-toast";
import { X } from "lucide-react";
import { getSecureUrl, generateFileName } from "@/lib/utils/download";

interface FilterState {
  selectedExams: string[];
  selectedSlots: string[];
  selectedYears: string[];
  selectedSemesters: string[];
  selectedCampuses: string[];
  selectedAnswerKeyIncluded: boolean;

  papers: IPaper[];
  filteredPapers: IPaper[];
  selectedPapers: IPaper[];
  filterOptions: Filters | undefined;
  appliedFilters: boolean;

  filtersPulled: boolean;
  currentPage: number;
  papersPerPage: number;

  paginatedPapers: IPaper[];
  totalPages: number;
  isDownloading: boolean;
}

interface FilterActions {
  setSelectedExams: (exams: string[]) => void;
  setSelectedSlots: (slots: string[]) => void;
  setSelectedYears: (years: string[]) => void;
  setSelectedSemesters: (semesters: string[]) => void;
  setSelectedCampuses: (campuses: string[]) => void;
  setSelectedAnswerKeyIncluded: (included: boolean) => void;

  setPapers: (papers: IPaper[]) => void;
  setFilteredPapers: (papers: IPaper[]) => void;
  setFilterOptions: (options: Filters | undefined) => void;

  setFiltersPulled: (pulled: boolean) => void;
  setAppliedFilters: (applied: boolean) => void;
  setCurrentPage: (page: number) => void;

  handleApplyFilters: (
    exams: string[],
    slots: string[],
    years: string[],
    campus: string[],
    semester: string[],
    anskey: boolean,
  ) => void;
  handleSelectPaper: (paper: IPaper, isSelected: boolean) => void;
  handleSelectAll: () => void;
  handleDeselectAll: () => void;
  handleDownloadSelected: () => Promise<void>;
  handleOpenInNewTab: () => void;
  filtersNotPulled: () => void;
  noAppliedFilters: () => void;
  closeFilters: () => void;
}

type FilterContextType = FilterState & FilterActions;

const FilterStateContext = createContext<FilterState | undefined>(undefined);
const FilterActionsContext = createContext<FilterActions | undefined>(
  undefined,
);

interface FilterProviderProps {
  children: ReactNode;
  subject: string | null;
}

export const FilterProvider: React.FC<FilterProviderProps> = ({
  children,
  subject,
}) => {
  const router = useRouter();

  const [selectedExams, setSelectedExams] = useState<string[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<string[]>([]);
  const [selectedCampuses, setSelectedCampuses] = useState<string[]>([]);
  const [selectedAnswerKeyIncluded, setSelectedAnswerKeyIncluded] =
    useState<boolean>(false);

  const [papers, setPapers] = useState<IPaper[]>([]);
  const [filteredPapers, setFilteredPapers] = useState<IPaper[]>([]);
  const [selectedPapers, setSelectedPapers] = useState<IPaper[]>([]);
  const [filterOptions, setFilterOptions] = useState<Filters>();

  useEffect(() => {
    setSelectedPapers([]);
  }, [subject]);

  const [filtersPulled, setFiltersPulled] = useState<boolean>(false);
  const [appliedFilters, setAppliedFilters] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [papersPerPage] = useState(12);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const downloadInProgress = useRef(false);

  const filtersNotPulled = useCallback(() => {
    setFiltersPulled(false);
  }, []);

  const noAppliedFilters = useCallback(() => {
    setAppliedFilters(false);
  }, []);

  const closeFilters = useCallback(() => {
    setFiltersPulled(false);
  }, []);

  const handleSelectPaper = useCallback(
    (paper: IPaper, isSelected: boolean) => {
      setSelectedPapers((prev) =>
        isSelected ? [...prev, paper] : prev.filter((p) => p._id !== paper._id),
      );
    },
    [],
  );

  const handleSelectAll = useCallback(() => {
    const currentPapers = appliedFilters ? filteredPapers : papers;
    setSelectedPapers(currentPapers);
  }, [papers, filteredPapers, appliedFilters]);

  const handleDeselectAll = useCallback(() => {
    setSelectedPapers([]);
  }, []);

  const searchParams = useSearchParams();

  const handleOpenInNewTab = useCallback(async () => {
    if (selectedPapers.length === 0) {
      toast.error("No papers selected to open in new tab.");
      return;
    }

    selectedPapers.forEach((paper) => {
      const url = `http://localhost:3000/paper/${paper._id}`;
      window.open(url, "_blank");
    });

    if (selectedPapers.length > 1) {
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const isFirefox = /firefox|fxios/i.test(ua);
      const isSafari =
        /safari/i.test(ua) && !/chrome|crios|chromium|edg|opr/i.test(ua);
      const helpUrl = isFirefox
        ? "https://support.mozilla.org/en-US/kb/pop-blocker-settings-exceptions-troubleshooting#w_pop-up-blocker-settings"
        : isSafari
          ? "https://support.apple.com/en-us/102524"
          : "https://support.google.com/chrome/answer/95472";

      toast(
        (t) => (
          <div className="flex items-start gap-2">
            <span>
              Opening selected papers — if only one opened,{" "}
              <a
                href={helpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#5B4CDB] underline dark:text-[#B2B8FF]"
              >
                allow pop-ups
              </a>{" "}
              in your address bar.
            </span>
            <button
              type="button"
              onClick={() => toast.dismiss(t.id)}
              aria-label="Dismiss notification"
              className="mt-0.5 shrink-0 rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ),
        {
          id: "open-multiple-papers-hint",
          duration: 6000,
          className:
            "!border-2 !border-black !bg-[#F3F5FF] !text-[#070114] !shadow-[2px_2px_0_0_#000] dark:!border-[#434dba] dark:!bg-[#0a0118] dark:!text-white dark:!shadow-[2px_2px_0_0_#434dba]",
        },
      );
    }
  }, [searchParams, selectedPapers]);

  const handleDownloadSelected = useCallback(async () => {
    if (downloadInProgress.current) return;
    if (selectedPapers.length === 0) {
      toast.error("No papers selected for download.");
      return;
    }
    downloadInProgress.current = true;
    setIsDownloading(true);
    const toastId = toast.loading(
      `Preparing ${selectedPapers.length} paper${selectedPapers.length > 1 ? "s" : ""} for download…`,
    );

    try {
      const zip = new JSZip();
      const uniquePapers = Array.from(
        new Set(selectedPapers.map((paper) => paper._id)),
      ).map((id) =>
        selectedPapers.find((paper) => paper._id === id),
      ) as IPaper[];

      let failedCount = 0;
      // Different papers can share a generated name (e.g. same subject/exam/slot/year
      // from different campuses). JSZip overwrites entries with the same path, so
      // append " (1)", " (2)", ... to keep every paper in the zip.
      const usedNames = new Map<string, number>();
      const getUniqueName = (name: string): string => {
        const count = usedNames.get(name) ?? 0;
        usedNames.set(name, count + 1);
        if (count === 0) return name;
        const dot = name.lastIndexOf(".");
        return dot > 0
          ? `${name.slice(0, dot)} (${count})${name.slice(dot)}`
          : `${name} (${count})`;
      };

      await Promise.all(
        uniquePapers.map(async (paper) => {
          try {
            const response = await fetch(getSecureUrl(paper.file_url));
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const blob = await response.blob();
            const filename = getUniqueName(generateFileName(paper));
            zip.file(filename, blob);
          } catch (err) {
            failedCount += 1;
            console.error(`Failed to fetch ${paper.file_url}`, err);
          }
        }),
      );

      if (failedCount === uniquePapers.length) {
        toast.error("Couldn't prepare the download. Please try again.", {
          id: toastId,
        });
        return;
      }

      function getDownloadName(
        params: ReadonlyURLSearchParams,
        key: string,
        fallback = "download",
      ): string {
        const value = params.get(key);
        if (!value) return fallback;
        return value.split(" [")[0]?.trim() ?? fallback;
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;

      a.download = `${getDownloadName(searchParams, "subject")}.zip`;

      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      posthog.capture("papers_bulk_downloaded", {
        download_count: uniquePapers.length - failedCount,
        total_selected: uniquePapers.length,
        failed_count: failedCount,
      });

      if (failedCount > 0) {
        toast.success(
          `Downloaded ${uniquePapers.length - failedCount} of ${uniquePapers.length} papers (${failedCount} failed).`,
          { id: toastId },
        );
      } else {
        toast.success("Download ready!", { id: toastId });
      }
    } catch (err) {
      console.error("Failed to prepare zip", err);
      toast.error("Something went wrong while zipping your files.", {
        id: toastId,
      });
    } finally {
      downloadInProgress.current = false;
      setIsDownloading(false);
    }
  }, [searchParams, selectedPapers]);

  const handleApplyFilters = useCallback(
    (
      exams: string[],
      slots: string[],
      years: string[],
      campus: string[],
      semester: string[],
      anskey: boolean,
    ) => {
      let pushContent = "/catalogue";
      if (subject) pushContent += `?subject=${encodeURIComponent(subject)}`;
      if (exams.length > 0)
        pushContent += `&exams=${encodeURIComponent(exams.join(","))}`;
      if (slots.length > 0)
        pushContent += `&slots=${encodeURIComponent(slots.join(","))}`;
      if (years.length > 0)
        pushContent += `&years=${encodeURIComponent(years.join(","))}`;
      if (campus.length > 0)
        pushContent += `&campus=${encodeURIComponent(campus.join(","))}`;
      if (semester.length > 0)
        pushContent += `&semester=${encodeURIComponent(semester.join(","))}`;
      if (anskey) pushContent += "&answerkey=true";

      router.replace(pushContent, { scroll: false });

      setSelectedExams(exams);
      setSelectedSlots(slots);
      setSelectedYears(years);
      setSelectedCampuses(campus);
      setSelectedSemesters(semester);
      setSelectedAnswerKeyIncluded(anskey);
      setCurrentPage(1);
    },
    [router, subject],
  );

  const paginatedPapers = useMemo(
    () =>
      filteredPapers.slice(
        (currentPage - 1) * papersPerPage,
        currentPage * papersPerPage,
      ),
    [filteredPapers, currentPage, papersPerPage],
  );

  const totalPages = useMemo(
    () =>
      Math.ceil(
        (appliedFilters ? filteredPapers.length : papers.length) /
          papersPerPage,
      ),
    [appliedFilters, filteredPapers.length, papers.length, papersPerPage],
  );

  const stateValue: FilterState = useMemo(
    () => ({
      selectedExams,
      selectedSlots,
      selectedYears,
      selectedSemesters,
      selectedCampuses,
      selectedAnswerKeyIncluded,
      papers,
      filteredPapers,
      selectedPapers,
      filterOptions,
      appliedFilters,
      filtersPulled,
      currentPage,
      papersPerPage,
      paginatedPapers,
      totalPages,
      isDownloading,
    }),
    [
      selectedExams,
      selectedSlots,
      selectedYears,
      selectedSemesters,
      selectedCampuses,
      selectedAnswerKeyIncluded,
      papers,
      filteredPapers,
      selectedPapers,
      filterOptions,
      appliedFilters,
      filtersPulled,
      currentPage,
      papersPerPage,
      paginatedPapers,
      totalPages,
      isDownloading,
    ],
  );

  const actionsValue: FilterActions = useMemo(
    () => ({
      setSelectedExams,
      setSelectedSlots,
      setSelectedYears,
      setSelectedSemesters,
      setSelectedCampuses,
      setSelectedAnswerKeyIncluded,
      setPapers,
      setFilteredPapers,
      setFilterOptions,
      setFiltersPulled,
      setAppliedFilters,
      setCurrentPage,
      handleApplyFilters,
      handleSelectPaper,
      handleSelectAll,
      handleDeselectAll,
      handleDownloadSelected,
      filtersNotPulled,
      noAppliedFilters,
      closeFilters,
      handleOpenInNewTab,
    }),
    [
      handleApplyFilters,
      handleSelectPaper,
      handleSelectAll,
      handleDeselectAll,
      handleDownloadSelected,
      handleOpenInNewTab,
      filtersNotPulled,
      noAppliedFilters,
      closeFilters,
    ],
  );

  return (
    <FilterActionsContext.Provider value={actionsValue}>
      <FilterStateContext.Provider value={stateValue}>
        {children}
      </FilterStateContext.Provider>
    </FilterActionsContext.Provider>
  );
};

export const useFilterState = (): FilterState => {
  const context = useContext(FilterStateContext);
  if (!context) {
    throw new Error("useFilterState must be used within a FilterProvider");
  }
  return context;
};

export const useFilterActions = (): FilterActions => {
  const context = useContext(FilterActionsContext);
  if (!context) {
    throw new Error("useFilterActions must be used within a FilterProvider");
  }
  return context;
};

export const useFilters = (): FilterContextType => {
  const state = useFilterState();
  const actions = useFilterActions();
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
};
