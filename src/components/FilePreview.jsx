import React, { useEffect, useState } from "react";

const FilePreview = ({ file, fileUrl, fileName, onClose }) => {
  const [previewSrc, setPreviewSrc] = useState("");
  const [isPdf, setIsPdf] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let objectUrl = null;

    if (file) {
      objectUrl = URL.createObjectURL(file);
      setPreviewSrc(objectUrl);
      setIsPdf(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    } else if (fileUrl) {
      setPreviewSrc(fileUrl);
      const nameToCheck = (fileName || fileUrl).toLowerCase();
      setIsPdf(nameToCheck.includes(".pdf") || fileUrl.includes("/raw/upload/"));
    }

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, fileUrl, fileName]);

  // Proper Download Function (Extension aur format lock rakhega)
  const handleDownload = async () => {
    try {
      setDownloading(true);
      const response = await fetch(previewSrc);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = blobUrl;

      // Ensure proper extension
      let finalName = file?.name || fileName || "EasyPrints_Document";
      if (isPdf && !finalName.toLowerCase().endsWith(".pdf")) {
        finalName += ".pdf";
      }

      link.download = finalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      // Fallback: Cloudinary direct attachment flag
      const fallbackUrl = previewSrc.includes("/upload/")
        ? previewSrc.replace("/upload/", "/upload/fl_attachment/")
        : previewSrc;
      window.open(fallbackUrl, "_blank");
    } finally {
      setDownloading(false);
    }
  };

  if (!previewSrc) return null;

  // Remote PDF ke liye Google Docs Viewer (download popup rokne ke liye)
  const iframeSrc =
    isPdf && !file
      ? `https://docs.google.com/gview?url=${encodeURIComponent(previewSrc)}&embedded=true`
      : `${previewSrc}#toolbar=0`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative flex h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b bg-gray-100 px-4 py-3">
          <h3 className="truncate text-sm font-semibold text-gray-800">
            {file?.name || fileName || "Document Preview"}
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="rounded-md bg-green-600 px-3 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {downloading ? "Downloading..." : "Download"}
            </button>
            <a
              href={previewSrc}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
            >
              Open Tab
            </a>
            <button
              onClick={onClose}
              className="rounded-md bg-red-500 px-3 py-1 text-xs font-medium text-white hover:bg-red-600"
            >
              Close ✕
            </button>
          </div>
        </div>

        {/* Preview Body */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-gray-200 p-2">
          {isPdf ? (
            <iframe
              src={iframeSrc}
              title="PDF Preview"
              className="h-full w-full rounded border bg-white"
            />
          ) : (
            <img
              src={previewSrc}
              alt="Document Preview"
              className="max-h-full max-w-full rounded object-contain shadow"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default FilePreview;