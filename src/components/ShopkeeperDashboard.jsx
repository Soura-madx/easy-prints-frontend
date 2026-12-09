import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import axios from 'axios';
import { QRCodeCanvas } from 'qrcode.react';

const socket = io('https://easy-prints-backend-1npm-install.onrender.com');

export default function ShopkeeperDashboard({ shopName }) {
  const { shopId } = useParams();
  const [orders, setOrders] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [filter, setFilter] = useState('Pending');
  const [searchQuery, setSearchQuery] = useState('');

  // Preview & Download States
  const [previewFile, setPreviewFile] = useState(null);
  const [useDirectViewer, setUseDirectViewer] = useState(false);
  const [downloadingUrl, setDownloadingUrl] = useState(null);

  const uploadLink = `${window.location.origin}/upload/${shopId}`;

  useEffect(() => {
    socket.on('connect', () => {
      setIsConnected(true);
      socket.emit('joinShopRoom', shopId);
    });

    const fetchOrders = async () => {
      try {
        const res = await axios.get(
          `https://easy-prints-backend-1npm-install.onrender.com/api/orders/${shopId}/dashboard-orders`
        );
        setOrders(res.data.orders || []);
      } catch (error) {
        console.error('Failed to fetch past orders', error);
      }
    };
    fetchOrders();

    socket.on('NEW_PRINT_ORDER', (newOrder) => {
      setOrders((prevOrders) => [newOrder, ...prevOrders]);
      const audio = new Audio('/notification.mp3');
      audio.play().catch(() => console.log('Audio blocked'));
    });

    const interval = setInterval(fetchOrders, 60000);

    return () => {
      socket.off('connect');
      socket.off('NEW_PRINT_ORDER');
      clearInterval(interval);
    };
  }, [shopId]);

  // Helper: Check if file is PDF
 const isPdfFile = (fileName = '', fileUrl = '') => {
    const lowerName = fileName.toLowerCase();
    const lowerUrl = fileUrl.toLowerCase();

    // Pehle Image check karo (purane /raw/upload/ PNG bhi image hi maane jayenge)
    const imageExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
    if (imageExts.some((ext) => lowerName.endsWith(ext) || lowerUrl.includes(ext))) {
      return false;
    }

    return lowerName.endsWith('.pdf') || lowerUrl.includes('.pdf');
  };

  // Proper Download Handler (Stops saving error code as PDF)
  const handleDownloadFile = async (fileUrl, fileName = 'EasyPrints_File') => {
    try {
      setDownloadingUrl(fileUrl);
      const response = await fetch(fileUrl);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentType = response.headers.get('content-type') || '';
      // Agar Cloudinary ne error page (HTML/JSON) bheja toh rok do
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        alert(
          'Cloudinary ne PDF block kar rakha hai! Cloudinary Dashboard > Settings > Security me "Allow delivery of PDF and ZIP files" ko ON karein.'
        );
        return;
      }

      const rawBlob = await response.blob();
      const isPdf = isPdfFile(fileName, fileUrl);

      // Force proper MIME type agar server ne generic octet-stream bheja ho
      const finalBlob =
        isPdf && !rawBlob.type.includes('pdf')
          ? new Blob([rawBlob], { type: 'application/pdf' })
          : rawBlob;

      const blobUrl = window.URL.createObjectURL(finalBlob);
      const link = document.createElement('a');
      link.href = blobUrl;

      let finalFileName = fileName;
      if (isPdf && !finalFileName.toLowerCase().endsWith('.pdf')) {
        finalFileName += '.pdf';
      }

      link.download = finalFileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error('Blob download failed, trying Cloudinary attachment fallback:', error);
      // Fallback: Cloudinary direct download flag
      const fallbackUrl = fileUrl.includes('/upload/')
        ? fileUrl.replace('/upload/', '/upload/fl_attachment/')
        : fileUrl;
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingUrl(null);
    }
  };

  const handleOpenPreview = (fileItem, tokenNumber) => {
    setUseDirectViewer(false);
    setPreviewFile({
      ...fileItem,
      tokenNumber,
      isPdf: isPdfFile(fileItem.fileName, fileItem.fileUrl),
    });
  };

  const handlePrintClick = async (orderId, filesArray) => {
    try {
      await axios.post('http://localhost:8080/print', { files: filesArray });

      await axios.put(
        `https://easy-prints-backend-1npm-install.onrender.com/api/orders/${orderId}/status`,
        {
          status: 'Completed',
          paymentUpdate: 'Paid',
        }
      );

      setOrders((prevOrders) =>
        prevOrders.map((order) =>
          order._id === orderId
            ? { ...order, status: 'Completed', payment: { ...order.payment, paymentStatus: 'Paid' } }
            : order
        )
      );
    } catch (error) {
      alert('Make sure the Local Print Agent is running on this PC!');
    }
  };

  // Filter & Search Logic Combined
  const filteredOrders = orders.filter((o) => {
    if (filter !== 'All' && o.status !== filter) return false;

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      const matchToken = o.tokenNumber?.toLowerCase().includes(query);
      const matchName = o.customerName?.toLowerCase().includes(query);
      const matchFileName = o.files?.some((f) => f.fileName?.toLowerCase().includes(query));

      if (!matchToken && !matchName && !matchFileName) return false;
    }

    return true;
  });

  return (
    <div className="min-h-screen bg-slate-900 text-white flex">
      {/* 1. SIDEBAR */}
      <div className="w-64 bg-slate-800/50 border-r border-white/10 flex-col p-6 hidden md:flex">
        <h2 className="text-2xl font-black text-[#f58025] mb-10">Easy Prints</h2>

        <nav className="flex-1 space-y-2">
          <button
            onClick={() => setFilter('Pending')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${
              filter === 'Pending' ? 'bg-[#f58025]/20 text-[#f58025]' : 'hover:bg-white/5'
            }`}
          >
            ⏱️ <span className="font-medium">Live Queue</span>
            {orders.filter((o) => o.status === 'Pending').length > 0 && (
              <span className="ml-auto bg-[#f58025] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {orders.filter((o) => o.status === 'Pending').length}
              </span>
            )}
          </button>

          <button
            onClick={() => setFilter('Completed')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${
              filter === 'Completed' ? 'bg-green-500/20 text-green-400' : 'hover:bg-white/5'
            }`}
          >
            ✅ <span className="font-medium">Recent Completed</span>
          </button>

          <button
            onClick={() => setFilter('All')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${
              filter === 'All' ? 'bg-white/10 text-white' : 'hover:bg-white/5'
            }`}
          >
            📁 <span className="font-medium">All Orders</span>
          </button>
        </nav>

        <div className="mt-auto bg-black/30 p-4 rounded-xl text-center">
          <div className="bg-white p-2 rounded-lg inline-block mb-3 shadow-lg">
            <QRCodeCanvas value={uploadLink} size={120} level={'H'} />
          </div>
          <p className="text-sm font-semibold text-gray-300 mb-1">Store QR Code</p>
          <button
            onClick={() => {
              navigator.clipboard.writeText(uploadLink);
              alert('Link Copied!');
            }}
            className="text-xs text-blue-400 hover:underline"
          >
            Copy Link
          </button>
        </div>
      </div>

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 p-4 md:p-8 h-screen overflow-y-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-white">
              {shopName || 'My Print Shop'} Dashboard
            </h1>
            <p className="text-gray-400 mt-1">Manage all your print orders here</p>
          </div>

          <div
            className={`px-4 py-2 rounded-full border text-sm flex items-center gap-2 font-medium shadow-lg ${
              isConnected
                ? 'bg-green-500/10 text-green-400 border-green-500/30'
                : 'bg-red-500/10 text-red-400 border-red-500/30'
            }`}
          >
            <div
              className={`w-2 h-2 rounded-full ${
                isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'
              }`}
            ></div>
            Agent {isConnected ? 'Online & Ready' : 'Offline'}
          </div>
        </div>

        {/* Search Bar & Mobile Filters */}
        <div className="flex flex-col md:flex-row gap-4 mb-8">
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-gray-400 text-lg">
              🔍
            </span>
            <input
              type="text"
              placeholder="Search by Token, Name, or File..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-12 pr-4 text-sm text-white focus:outline-none focus:border-[#f58025] transition-colors shadow-inner"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 flex items-center pr-4 text-gray-400 hover:text-white"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex gap-2 md:hidden overflow-x-auto pb-2 scrollbar-hide shrink-0 items-center">
            {['Pending', 'Completed', 'All'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-5 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                  filter === f
                    ? 'bg-[#f58025] text-white shadow-lg shadow-orange-500/20'
                    : 'bg-white/10 text-gray-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Orders Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredOrders.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center py-24 text-gray-500 bg-white/5 rounded-3xl border border-white/10 border-dashed">
              <span className="text-6xl mb-4">📭</span>
              <p className="text-xl font-medium">
                {searchQuery
                  ? 'No matching orders found.'
                  : `No ${filter.toLowerCase()} orders right now.`}
              </p>
              {!searchQuery && (
                <p className="text-sm mt-2">New orders will appear here automatically.</p>
              )}
            </div>
          ) : (
            filteredOrders.map((order) => {
              const isCashPending =
                order.payment?.paymentMethod === 'Cash' &&
                order.payment?.paymentStatus === 'Pending';

              return (
                <div
                  key={order._id}
                  className={`rounded-2xl p-5 border transition-all duration-300 flex flex-col h-full ${
                    order.status === 'Completed'
                      ? 'bg-green-900/10 border-green-500/30'
                      : 'bg-white/5 border-[#005596]/50 hover:border-[#f58025] hover:shadow-xl hover:shadow-orange-500/10'
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex justify-between items-start mb-4 border-b border-white/10 pb-4">
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wider mb-1 font-semibold">
                        Token Number
                      </p>
                      <h3
                        className={`text-4xl font-black ${
                          order.status === 'Completed' ? 'text-green-400' : 'text-[#f58025]'
                        }`}
                      >
                        {order.tokenNumber || '---'}
                      </h3>
                      <p
                        className="text-sm text-gray-300 mt-1 truncate max-w-[120px]"
                        title={order.customerName}
                      >
                        👤 {order.customerName}
                      </p>
                    </div>
                    <div className="text-right">
                      {isCashPending ? (
                        <span className="text-xs font-bold px-3 py-1 rounded-full uppercase bg-red-500/20 text-red-400 animate-pulse border border-red-500/30">
                          ⚠️ Cash Pending
                        </span>
                      ) : (
                        <span className="text-xs font-bold px-3 py-1 rounded-full uppercase bg-green-500/20 text-green-400">
                          ✅ Paid {order.payment?.paymentMethod || ''}
                        </span>
                      )}
                      <p className="text-lg font-bold mt-2">
                        ₹{order.payment?.finalPaidAmount || '0.00'}
                      </p>
                    </div>
                  </div>

                  {/* Files List */}
                  <div
                    className="flex-1 overflow-y-auto mb-4 space-y-2 pr-1"
                    style={{ maxHeight: '180px' }}
                  >
                    {order.files?.map((fileItem, idx) => {
                      const isPdf = isPdfFile(fileItem.fileName, fileItem.fileUrl);
                      const isDownloadingThis = downloadingUrl === fileItem.fileUrl;

                      return (
                        <div
                          key={idx}
                          className="bg-black/40 p-3 rounded-xl border border-white/5 flex flex-col justify-between"
                        >
                          <div className="flex justify-between items-center gap-2 mb-2">
                            <p
                              className="text-sm font-semibold truncate flex-1"
                              title={fileItem.fileName}
                            >
                              {isPdf ? '📄' : '🖼️'} {fileItem.fileName}
                            </p>

                            {/* Preview & Download Buttons */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenPreview(fileItem, order.tokenNumber)}
                                className="text-xs text-blue-400 bg-blue-500/15 hover:bg-blue-500/30 px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap font-medium"
                              >
                                👁️ Preview
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadFile(fileItem.fileUrl, fileItem.fileName)
                                }
                                disabled={isDownloadingThis}
                                title="Download File"
                                className="text-xs text-green-400 bg-green-500/15 hover:bg-green-500/30 px-2 py-1 rounded-lg transition-colors disabled:opacity-50"
                              >
                                {isDownloadingThis ? '...' : '⬇️'}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-gray-300">
                              {fileItem.settings?.paperSize}
                            </span>
                            <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-gray-300">
                              {fileItem.settings?.color}
                            </span>
                            <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-gray-300">
                              {fileItem.settings?.sides === 'both' ? 'Duplex' : 'Single'}
                            </span>
                            <span className="text-[10px] bg-[#f58025]/20 text-[#f58025] px-2 py-0.5 rounded font-bold">
                              {fileItem.settings?.copies} Copies
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Bottom Action Button */}
                  <div className="mt-auto pt-2">
                    {order.status === 'Pending' ? (
                      <button
                        onClick={() => handlePrintClick(order._id, order.files)}
                        disabled={!isConnected}
                        className={`w-full font-bold py-3.5 rounded-xl transition-all shadow-lg flex justify-center items-center gap-2 ${
                          !isConnected
                            ? 'bg-gray-600 text-gray-300 cursor-not-allowed'
                            : isCashPending
                            ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/20'
                            : 'bg-[#f58025] hover:bg-orange-600 text-white shadow-orange-500/20'
                        }`}
                      >
                        {isConnected
                          ? isCashPending
                            ? `💵 Collect ₹${order.payment?.finalPaidAmount} & Print`
                            : '🖨️ Print Now'
                          : 'Agent Offline'}
                      </button>
                    ) : (
                      <div className="w-full bg-green-500/10 text-green-400 text-center font-bold py-3.5 rounded-xl border border-green-500/20 flex items-center justify-center gap-2">
                        ✅ Printed Successfully
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 3. IN-APP FILE PREVIEW MODAL (PDF & IMAGE) */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="relative flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-900 border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-800 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#f58025] font-bold uppercase">
                  Token #{previewFile.tokenNumber || '---'}
                </p>
                <h3 className="truncate text-sm font-semibold text-white">
                  {previewFile.fileName || 'Document Preview'}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {previewFile.isPdf && (
                  <button
                    type="button"
                    onClick={() => setUseDirectViewer((prev) => !prev)}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-gray-200 hover:bg-white/20 transition-colors"
                  >
                    {useDirectViewer ? 'Use Google Viewer' : 'Direct View'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDownloadFile(previewFile.fileUrl, previewFile.fileName)}
                  disabled={downloadingUrl === previewFile.fileUrl}
                  className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
                >
                  {downloadingUrl === previewFile.fileUrl ? 'Downloading...' : '⬇️ Download'}
                </button>

                <a
                  href={previewFile.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  Open Tab ↗
                </a>

                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="rounded-lg bg-red-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600 transition-colors"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-950 p-3">
              {previewFile.isPdf ? (
                <iframe
                  src={
                    useDirectViewer
                      ? `${previewFile.fileUrl}#toolbar=1`
                      : `https://docs.google.com/gview?url=${encodeURIComponent(
                          previewFile.fileUrl
                        )}&embedded=true`
                  }
                  title="PDF Preview"
                  className="h-full w-full rounded-xl border border-white/10 bg-white"
                />
              ) : (
                <img
                  src={previewFile.fileUrl}
                  alt={previewFile.fileName || 'Document Preview'}
                  className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}