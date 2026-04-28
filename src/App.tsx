import React, { useState, useEffect, useRef } from 'react';
import { 
  LayoutDashboard, 
  Map as MapIcon, 
  Flag, 
  Users, 
  LogOut,
  Upload,
  ArrowRight,
  MoreVertical,
  ChevronRight,
  Filter,
  Search,
  CheckCircle,
  AlertTriangle,
  MapPin,
  TrendingUp,
  TrendingDown,
  Minus,
  Loader2,
  FileText,
  Plus,
  RefreshCw,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from '@google/genai';
import { db } from './lib/firebase';

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
import { 
  collection, 
  addDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  doc, 
  updateDoc, 
  deleteDoc, 
  getDocs, 
  writeBatch,
  serverTimestamp 
} from 'firebase/firestore';
import Papa from 'papaparse';
import toast, { Toaster } from 'react-hot-toast';

// Types
type Page = 'dashboard' | 'map' | 'priority' | 'resources';
type WorkflowStep = 'input' | 'processing' | 'ready';

interface AreaRaw {
  id?: string;
  location: string;
  issue_type: string;
  severity: number;
  people_affected: number;
  description: string;
  processed: boolean;
}

interface Area {
  id?: string;
  name: string;
  issue: string;
  severity: number;
  people: number;
  score: number;
  urgency: 'Low' | 'Medium' | 'High';
  reason: string;
  location: { lat: number; lng: number };
  createdAt?: any;
}

interface Resource {
  id?: string;
  name: string;
  type: string;
  available: number;
  status: 'Available' | 'Low Stock' | 'Out of Stock';
}

// Helper: Badge
const Badge = ({ children, variant = 'info', className = '' }: { children: React.ReactNode, variant?: 'critical' | 'medium' | 'low' | 'info' | 'neutral', className?: string }) => {
  const styles = {
    critical: 'bg-red-50 text-red-600 border-red-200',
    medium: 'bg-orange-50 text-orange-600 border-orange-200',
    low: 'bg-green-50 text-green-600 border-green-200',
    info: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    neutral: 'bg-gray-100 text-gray-800 border-gray-200'
  };
  return (
    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${styles[variant]} ${className}`}>
      {children}
    </span>
  );
};

// Helper: Sidebar Item
const SidebarItem = ({ icon: Icon, label, active, disabled, onClick }: { icon: any, label: string, active: boolean, disabled?: boolean, onClick: () => void }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`w-full flex flex-col items-center py-4 px-1 transition-all duration-200 group relative ${
      disabled ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'
    } ${
      active ? 'text-black' : 'text-gray-400 hover:text-black'
    }`}
  >
    {active && <div className="absolute left-0 top-0 bottom-0 w-[4px] bg-black rounded-r-full" />}
    <div className={`p-2 rounded-xl transition-colors ${active ? 'bg-gray-100' : 'group-hover:bg-gray-50'}`}>
      <Icon size={20} />
    </div>
    <span className={`text-[10px] mt-1.5 font-bold tracking-tight ${active ? 'text-black' : 'text-gray-400'}`}>{label}</span>
  </button>
);

// --- Reusable Components ---
const Card = ({ children, className = '' }: { children: React.ReactNode, className?: string }) => (
  <div className={`bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col ${className}`}>
    {children}
  </div>
);

const CardHeader = ({ title, subtitle, action }: { title: string, subtitle?: string, action?: React.ReactNode }) => (
  <div className="px-6 py-5 border-b border-gray-100 flex justify-between items-start shrink-0">
    <div>
      <h3 className="text-base font-bold text-gray-900 tracking-tight">{title}</h3>
      {subtitle && <p className="text-xs text-gray-500 font-medium mt-1">{subtitle}</p>}
    </div>
    {action && <div>{action}</div>}
  </div>
);

const TabButton = ({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon?: React.ReactNode, label: string }) => (
  <button 
    title={label}
    onClick={onClick}
    className={`flex-1 py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm font-bold transition-all ${
      active ? 'bg-black text-white shadow-md' : 'bg-transparent text-gray-500 hover:text-black hover:bg-gray-50'
    }`}
  >
    {icon} {label}
  </button>
);

const ButtonPrimary = ({ children, className = '', ...props }: any) => (
  <button className={`bg-black text-white px-8 py-3.5 rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-gray-800 transition-all text-sm shadow-xl shadow-black/10 disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed ${className}`} {...props}>
    {children}
  </button>
);

// --- Workflow Step 1: Input ---
const InputPage = ({ onNext }: { onNext: () => void }) => {
  const [activeTab, setActiveTab] = useState<'csv' | 'manual'>('csv');
  const [manualEntry, setManualEntry] = useState<Partial<AreaRaw>>({
    location: '',
    issue_type: 'Water Shortage',
    severity: 5,
    people_affected: 0,
    description: ''
  });
  const [isUploading, setIsUploading] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const batch = writeBatch(db);
          results.data.forEach((row: any) => {
            const docRef = doc(collection(db, 'areas_raw'));
            batch.set(docRef, {
              location: row.location || 'Unknown',
              issue_type: row.issue_type || 'General',
              severity: parseInt(row.severity) || 5,
              people_affected: parseInt(row.people_affected) || 0,
              description: row.description || '',
              processed: false,
              createdAt: serverTimestamp()
            });
          });
          await batch.commit();
          toast.success(`Successfully uploaded ${results.data.length} records`);
          onNext();
        } catch (err) {
          toast.error("Upload failed. Check your CSV format.");
          console.error(err);
        } finally {
          setIsUploading(false);
        }
      }
    });
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualEntry.location || !manualEntry.description) {
      toast.error("Please fill in location and description");
      return;
    }

    try {
      await addDoc(collection(db, 'areas_raw'), {
        ...manualEntry,
        processed: false,
        createdAt: serverTimestamp()
      });
      toast.success("Entry added");
      onNext();
    } catch (err) {
      toast.error("Failed to add entry");
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-white overflow-hidden h-full font-sans">
      {/* Step Header */}
      <div className="px-6 md:px-10 py-8 flex flex-col md:flex-row justify-between items-start shrink-0 gap-4">
        <div>
          <p className="text-gray-900 text-sm font-semibold mb-1">Step 1 of 3</p>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 tracking-tight">Upload Data</h1>
          <p className="text-gray-500 mt-2 text-sm max-w-2xl leading-relaxed">
            Upload your raw data or add entries manually. The system will analyze and prioritize areas based on impact.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto lg:overflow-hidden px-6 md:px-10 pb-10 flex flex-col lg:flex-row gap-8">
        {/* Main Panel */}
        <Card className="flex-1 flex flex-col overflow-hidden w-full max-w-4xl mx-auto lg:mx-0 shadow-xl border-gray-100">
          {/* Tabs */}
          <div className="px-4 md:px-10 pt-8 pb-4 shrink-0 flex justify-center">
             <div className="flex border border-gray-100 rounded-[22px] p-1.5 gap-1 bg-gray-50/50 w-full max-w-md">
               <TabButton active={activeTab === 'csv'} onClick={() => setActiveTab('csv')} icon={<FileText size={18} />} label="Upload CSV" />
               <TabButton active={activeTab === 'manual'} onClick={() => setActiveTab('manual')} icon={<Plus size={18} />} label="Manual Entry" />
             </div>
          </div>

          <div className="flex-1 flex flex-col px-6 md:px-10 pb-6 overflow-y-auto scrollbar-hide">
             {activeTab === 'csv' && (
                <div className="flex flex-col h-full">
                  <label className="flex-1 min-h-[220px] md:min-h-[280px] border-2 border-dashed border-gray-200 rounded-[32px] flex flex-col items-center justify-center cursor-pointer hover:bg-gray-50/50 hover:border-gray-300 transition-all group overflow-hidden relative w-full mb-6 py-6 md:py-10">
                    <div className="flex flex-col items-center text-center p-4">
                       <div className="w-12 h-12 md:w-16 md:h-16 rounded-full bg-gray-50 flex items-center justify-center mb-4 md:mb-6 group-hover:scale-110 transition-transform">
                          <Upload size={28} className="text-gray-900" />
                       </div>
                       <h3 className="text-lg md:text-xl font-bold text-gray-900 tracking-tight">Drag and drop your CSV file here</h3>
                       <p className="text-gray-400 mt-2 text-sm font-medium">or</p>
                       <div className="mt-4 md:mt-6 px-8 md:px-10 py-2.5 md:py-3 bg-black text-white rounded-xl text-sm font-bold shadow-lg shadow-black/10 hover:bg-gray-800 transition-all flex items-center gap-2">
                          Browse Files
                       </div>
                    </div>
                    <input type="file" className="hidden" accept=".csv" onChange={handleFileUpload} disabled={isUploading} />
                  </label>
                  
                  <div className="flex items-center gap-2 text-xs text-gray-400 font-semibold mb-6 md:mb-8 px-2 shrink-0">
                     <AlertTriangle size={14} /> Maximum file size: 10MB
                  </div>

                  <div className="bg-gray-50/80 border border-gray-100 rounded-[24px] p-5 md:p-7 shrink-0">
                     <h4 className="text-sm font-bold text-gray-900 mb-4 tracking-tight">CSV Format Guide</h4>
                     <div className="flex flex-wrap gap-2.5 mb-4">
                        {['location', 'issue_type', 'severity (1-10)', 'people_affected', 'description'].map(tag => (
                          <span key={tag} className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] font-bold text-gray-700 shadow-sm">{tag}</span>
                        ))}
                     </div>
                     <p className="text-xs text-gray-500 font-medium leading-relaxed">
                        <span className="text-gray-900 font-bold mr-1">Example:</span> New Delhi, Water Shortage, 8, 12000, Water supply disrupted for 3 days
                     </p>
                  </div>
                </div>
             )}

             {activeTab === 'manual' && (
                <form onSubmit={handleManualSubmit} className="flex flex-col h-full gap-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 shrink-0">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Location</label>
                      <input 
                        placeholder="e.g. District 12" 
                        required
                        className="w-full h-11 bg-white border border-gray-200 shadow-sm rounded-xl px-4 text-sm focus:ring-1 focus:ring-gray-900 outline-none transition-all placeholder:text-gray-400 font-medium"
                        value={manualEntry.location}
                        onChange={e => setManualEntry({...manualEntry, location: e.target.value})}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Issue Category</label>
                      <select 
                        required
                        className="w-full h-11 bg-white border border-gray-200 shadow-sm rounded-xl px-4 text-sm focus:ring-1 focus:ring-gray-900 outline-none transition-all appearance-none font-medium cursor-pointer"
                        value={manualEntry.issue_type}
                        onChange={e => setManualEntry({...manualEntry, issue_type: e.target.value})}
                      >
                        <option>Water Shortage</option>
                        <option>Health & Sanitation</option>
                        <option>Food Insecurity</option>
                        <option>Shelter & Housing</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 shrink-0">
                    <div className="space-y-1.5 flex flex-col">
                      <label className="text-xs font-semibold text-gray-700">Severity Impact: {manualEntry.severity}</label>
                      <input 
                        type="range" min="1" max="10" 
                        className="w-full h-11 accent-gray-900 cursor-pointer"
                        value={manualEntry.severity}
                        onChange={e => setManualEntry({...manualEntry, severity: parseInt(e.target.value)})}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Est. People Affected</label>
                      <input 
                        type="number" 
                        placeholder="0" 
                        className="w-full h-11 bg-white border border-gray-200 shadow-sm rounded-xl px-4 text-sm focus:ring-1 focus:ring-gray-900 outline-none transition-all placeholder:text-gray-400 font-medium"
                        value={manualEntry.people_affected || ''}
                        onChange={e => setManualEntry({...manualEntry, people_affected: parseInt(e.target.value) || 0})}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5 flex flex-col flex-1">
                    <label className="text-xs font-semibold text-gray-700">Detailed Report Description</label>
                    <textarea 
                      placeholder="Enter specific details about the ongoing crisis..." 
                      required
                      className="w-full flex-1 bg-white border border-gray-200 shadow-sm rounded-xl p-4 text-sm focus:ring-1 focus:ring-gray-900 outline-none transition-all resize-none placeholder:text-gray-400 font-medium"
                      value={manualEntry.description}
                      onChange={e => setManualEntry({...manualEntry, description: e.target.value})}
                    />
                  </div>
                  <ButtonPrimary type="submit" className="w-full h-12 mt-2">
                    Add Record <Plus size={16} />
                  </ButtonPrimary>
                </form>
             )}

          </div>

          {/* Card Footer */}
          <div className="px-6 md:px-10 flex flex-col sm:flex-row items-center justify-between py-6 md:py-8 shrink-0 border-t border-gray-50 mt-auto gap-4">
             <div className="flex items-center gap-2 text-sm text-gray-500 font-bold cursor-pointer hover:text-black transition-all group">
                <Upload size={16} className="group-hover:-translate-y-0.5 transition-transform" /> Download Sample CSV
             </div>
             <ButtonPrimary onClick={onNext} className="w-full sm:w-auto shadow-lg shadow-black/10">
               Continue to Processing <ArrowRight size={18} />
             </ButtonPrimary>
          </div>
        </Card>

        {/* Right Info Panel */}
        <div className="w-full lg:w-[380px] shrink-0 flex flex-col gap-6">
           <Card className="p-6 md:p-8 bg-white">
              <h3 className="text-lg md:text-xl font-bold text-gray-900 mb-6 md:mb-8">What happens next?</h3>
              <div className="relative">
                 {/* Timeline Dashed Line */}
                 <div className="absolute left-[19px] top-6 bottom-6 w-px border-l-2 border-dashed border-gray-200" />
                 
                 {[
                   { icon: <div className="space-y-0.5"><div className="w-4 h-1.5 border-2 border-current rounded-full" /><div className="w-4 h-1.5 border-2 border-current rounded-full" /><div className="w-4 h-1.5 border-2 border-current rounded-full" /></div>, title: "1. Data Upload", desc: "Your data will be securely stored in our database." },
                   { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v2"/><path d="M12 20v2"/><path d="M5 5l1.5 1.5"/><path d="M17.5 17.5L19 19"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M5 19l1.5-1.5"/><path d="M17.5 6.5L19 5"/><path d="M13 8a2 2 0 1 0-2 2v4a2 2 0 1 0 2-2z"/></svg>, title: "2. Data Processing", desc: "The system will analyze each entry and generate priority scores." },
                   { icon: <div className="flex items-end gap-1 h-5"><div className="w-1.5 h-2 border-2 border-current rounded-sm"/><div className="w-1.5 h-3 border-2 border-current rounded-sm"/><div className="w-1.5 h-5 border-2 border-current rounded-sm"/></div>, title: "3. Results & Insights", desc: "View prioritized areas, maps, and recommended actions." }
                 ].map((item, i) => (
                   <div key={i} className="flex gap-5 mb-8 last:mb-0 relative z-10">
                      <div className="w-10 h-10 shrink-0 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-700">
                         {item.icon}
                      </div>
                      <div className="pt-0.5">
                         <h4 className="text-[15px] font-bold text-gray-900 leading-none">{item.title}</h4>
                         <p className="text-sm text-gray-500 mt-2 leading-relaxed">{item.desc}</p>
                      </div>
                   </div>
                 ))}
              </div>
           </Card>

        </div>
      </div>
    </div>
  );
};

// --- Workflow Step 2: Processing ---
const ProcessingPage = ({ onComplete }: { onComplete: () => void }) => {
  const [initialQueue, setInitialQueue] = useState<AreaRaw[]>([]);
  const [processedCount, setProcessedCount] = useState(0);
  const [currentProcessingId, setCurrentProcessingId] = useState<string | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const processingRef = useRef(false);

  useEffect(() => {
    // Grab the queue on mount
    const fetchQueue = async () => {
      const q = query(collection(db, 'areas_raw'), orderBy('createdAt', 'asc'));
      const snap = await getDocs(q);
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as AreaRaw)).filter(i => !i.processed);
      setInitialQueue(data);
    };
    fetchQueue();
  }, []);

  const processAll = async () => {
    if (processingRef.current || initialQueue.length === 0) return;
    processingRef.current = true;
    
    let count = 0;
    for (const item of initialQueue) {
      setCurrentProcessingId(item.id || null);
      
      try {
        // Mocking AI processing to speed up development
        const analysis = {
          priority_score: Math.floor(Math.random() * 40) + 50 + (item.severity * 2), // random score based roughly on severity
          urgency: item.severity > 7 ? "High" : item.severity > 4 ? "Medium" : "Low",
          short_reason: `Mock analysis reason based on ${item.issue_type} in ${item.location}`
        };

        const mockLocation = {
          lat: -1.2 + (Math.random() * 0.1),
          lng: 36.8 + (Math.random() * 0.1)
        };

        const processedArea: Area = {
          name: item.location,
          issue: item.issue_type,
          severity: item.severity,
          people: item.people_affected,
          score: Math.min(100, analysis.priority_score),
          urgency: analysis.urgency as 'Low' | 'Medium' | 'High',
          reason: analysis.short_reason,
          location: mockLocation,
          createdAt: serverTimestamp()
        };

        await addDoc(collection(db, 'areas'), processedArea);
        await deleteDoc(doc(db, 'areas_raw', item.id!));
        
        count++;
        setProcessedCount(count);
      } catch (err) {
        console.error(err);
        count++;
        setProcessedCount(count); // Still increment to continue
      }
      
      // Artificial delay for UI visibility
      await new Promise(r => setTimeout(r, 600)); // Also reduced delay
    }
    
    setCurrentProcessingId(null);
    setIsFinished(true);
    processingRef.current = false;
  };

  useEffect(() => {
    if (initialQueue.length > 0 && !processingRef.current && !isFinished) {
      processAll();
    }
  }, [initialQueue]);

  const total = initialQueue.length;
  const progressPercent = total === 0 ? 0 : Math.round((processedCount / total) * 100);

  // We want to show a moving window of items (e.g. 5 items around the current processing one)
  // But since the screenshot shows a static-like list with statuses, let's just show up to 5 items:
  // previous ones, current one, next ones.
  const displayItems = initialQueue.slice(Math.max(0, processedCount - 2), Math.max(5, processedCount + 3)).slice(0, 5);

  return (
    <div className="flex-1 flex flex-col bg-white overflow-hidden h-full font-sans">
      {/* Step Header */}
      <div className="px-10 py-8 flex justify-between items-start shrink-0">
        <div>
          <p className="text-gray-900 text-sm font-semibold mb-1">Step 2 of 3</p>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Data Analysis</h1>
          <p className="text-gray-500 mt-2 text-sm max-w-2xl leading-relaxed">
            The system is analyzing your data and generating priority insights.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 md:px-10 pb-10 flex flex-col items-center">
        <Card className="w-full max-w-4xl flex flex-col items-center py-8 md:pt-16 md:pb-12 px-6 md:px-12 shadow-xl border-gray-100">
           {/* Brain/AI Icon area */}
           <div className="flex flex-col items-center mb-8">
              <div className="w-16 h-16 flex items-center justify-center mb-2 text-gray-900">
                 <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-5.224 4.668ab3 3 0 0 0 1.152 5.811 4 4 0 0 0 6.07 1.4A4 4 0 0 0 12 18a4 4 0 0 0 3.999-1.002 4 4 0 0 0 6.07-1.4 3 3 0 0 0 1.152-5.811 4 4 0 0 0-5.224-4.668A3 3 0 1 0 12 5Z"/>
                    <path d="M12 5v13"/>
                 </svg>
              </div>
              <div className="flex gap-1.5 mb-6">
                 <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0 }} className="w-1.5 h-1.5 bg-gray-900 border border-gray-900 rounded-full" />
                 <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0.3 }} className="w-1.5 h-1.5 bg-gray-900 border border-gray-900 rounded-full" />
                 <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0.6 }} className="w-1.5 h-1.5 bg-gray-900 border border-gray-900 rounded-full" />
              </div>
              <div className="text-sm font-semibold text-gray-900">Analyzing severity and impact...</div>
           </div>

           {/* Progress Bar */}
           <div className="w-full max-w-xl mb-4">
              <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
                 <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPercent}%` }}
                    className="h-full bg-gray-900 rounded-full transition-all duration-300"
                 />
              </div>
           </div>
           
           <div className="text-lg font-medium text-gray-900 mb-12 flex items-baseline gap-2">
             <span>Processing</span>
             <span className="text-3xl font-bold">{processedCount}</span>
             <span className="text-xl text-gray-500">/ {total}</span>
           </div>

           {/* List */}
           <div className="w-full border-t border-gray-100 flex flex-col">
              {displayItems.map((item, idx) => {
                 const isProcessed = initialQueue.indexOf(item) < processedCount;
                 const isProcessing = item.id === currentProcessingId;
                 const isQueued = initialQueue.indexOf(item) > processedCount;

                 return (
                   <div key={item.id || idx} className="flex items-center justify-between py-5 border-b border-gray-100 last:border-0 px-4">
                      <div className="flex items-center gap-6">
                         <div className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-500 shrink-0 border border-gray-200 shadow-sm">
                            <MapPin size={16} />
                         </div>
                         <div className="text-[15px] font-semibold text-gray-900 min-w-[120px]">
                            {item.location}
                         </div>
                         <div className="text-[13px] text-gray-500 font-medium ml-8">
                            {isProcessed && "Processed successfully"}
                            {isProcessing && "Analyzing data..."}
                            {isQueued && "Queued"}
                         </div>
                      </div>
                      <div className="w-6 flex justify-center shrink-0">
                         {isProcessed && <CheckCircle size={20} className="text-green-600 fill-green-600" color="white" />}
                         {isProcessing && <Loader2 size={20} className="text-gray-900 animate-spin" />}
                         {isQueued && <div className="w-1.5 h-1.5 bg-gray-300 rounded-full" />}
                      </div>
                   </div>
                 );
              })}
           </div>

           <div className="mt-8 text-xs text-gray-500 font-medium">
              Please keep this window open.
           </div>

           {isFinished && (
             <motion.div 
               initial={{ opacity: 0, y: 10 }}
               animate={{ opacity: 1, y: 0 }}
               className="mt-8"
             >
                <ButtonPrimary onClick={onComplete}>View Dashboard</ButtonPrimary>
             </motion.div>
           )}
        </Card>
      </div>
    </div>
  );
};

// --- Component: IncidentMapView ---
const IncidentMapView = ({ areas, showLegend = false, className = "", onClick }: { areas: Area[], showLegend?: boolean, className?: string, onClick?: () => void }) => {
  if (areas.length === 0) {
     return <div className={`flex items-center justify-center bg-gray-50 text-gray-400 font-bold ${className}`}>No data available</div>;
  }

  return (
    <div className={`relative overflow-hidden w-full h-full cursor-pointer ${className}`} onClick={onClick}>
       {/* Background Map */}
       <iframe 
         width="100%" 
         height="100%" 
         style={{ border: 0 }} 
         loading="lazy" 
         title="Google Maps"
         allowFullScreen 
         referrerPolicy="no-referrer-when-downgrade" 
         src={`https://maps.google.com/maps?q=${areas[0].location.lat || -1.2},${areas[0].location.lng || 36.8}&z=11&output=embed`}
         className="grayscale opacity-80 contrast-125 w-full h-full absolute inset-0 pointer-events-none mix-blend-multiply"
       />

       {/* Map Nodes representing data */}
       <div className="absolute inset-0 w-full h-full pointer-events-none z-10">
         {areas.map((area, i) => {
             const isCritical = area.score >= 80;
             const isMed = area.score >= 40 && area.score < 80;
             return (
               <motion.div 
                 initial={{ scale: 0 }}
                 animate={{ scale: 1 }}
                 key={i}
                 className="absolute group flex flex-col items-center pointer-events-auto"
                 style={{ 
                   top: `${30 + ((i*17) % 40)}%`, 
                   left: `${20 + ((i*23) % 60)}%`,
                   zIndex: Math.round(area.score) 
                 }}
               >
                 {/* No heatmap blur here - gradient removed as per request */}

                 {/* Foreground Node */}
                 {isCritical ? (
                    <div className="relative flex justify-center items-center">
                       <div className="absolute -inset-8 bg-red-100 rounded-full animate-ping opacity-20" />
                       <div className="w-5 h-5 bg-red-600 rounded-full border-[3px] border-white shadow-lg relative z-10" />
                    </div>
                 ) : (
                    <div className={`w-8 h-8 rounded-full border-[2px] border-white shadow-md flex justify-center items-center text-[10px] font-bold text-white z-10 ${isMed ? 'bg-orange-500' : 'bg-green-600'}`}>
                       {area.score}
                    </div>
                 )}
                 <div className="mt-2 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm text-xs font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-20 tooltip pointer-events-none">
                    {area.name} <span className="text-gray-400 font-medium ml-1">| {area.issue}</span>
                 </div>
               </motion.div>
             );
         })}
       </div>

       {showLegend && (
          <div className="absolute top-6 left-6 w-56 bg-white/95 backdrop-blur-md p-5 rounded-2xl border border-gray-200 shadow-sm z-20 pointer-events-none">
             <h4 className="text-xs font-bold uppercase tracking-widest text-gray-900 mb-4 px-1">Risk Legend</h4>
             <div className="space-y-3">
                <div className="flex items-center gap-3">
                   <div className="w-3 h-3 rounded-full bg-red-600 border-2 border-white shadow-sm" />
                   <span className="text-[11px] font-bold text-gray-700 tracking-tight">Critical (80+)</span>
                </div>
                <div className="flex items-center gap-3">
                   <div className="w-3 h-3 rounded-full bg-orange-500 border-2 border-white shadow-sm" />
                   <span className="text-[11px] font-bold text-gray-700 tracking-tight">Elevated (40-79)</span>
                </div>
                <div className="flex items-center gap-3">
                   <div className="w-3 h-3 rounded-full bg-green-500 border-2 border-white shadow-sm" />
                   <span className="text-[11px] font-bold text-gray-700 tracking-tight">Standard (0-39)</span>
                </div>
             </div>
          </div>
       )}
    </div>
  );
};

// --- Page: Dashboard ---
const Dashboard = ({ areas, resources, onAllocate, onNavigate }: { areas: Area[], resources: Resource[], onAllocate: (district: string, resId: string) => void, onNavigate: (page: Page) => void }) => {
  const topArea = [...areas].sort((a,b) => b.score - a.score)[0];
  const priorityList = [...areas].sort((a,b) => b.score - a.score).slice(0, 3);
  const volunteers = resources.find(r => r.name.toLowerCase().includes('volunteer')) || resources[0];
  const kits = resources.find(r => r.name.toLowerCase().includes('kit')) || resources[1];

  return (
    <div className="min-h-full px-6 md:px-10 pb-10 w-full max-w-[1400px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5 pt-2 lg:grid-rows-2">
      
      {/* Priority Map */}
      <Card className="flex flex-col relative overflow-hidden min-h-0 p-0 border-0 group/card">
        <div className="flex-1 relative overflow-hidden bg-gray-50 rounded-2xl border border-gray-200">
          <IncidentMapView 
            areas={areas} 
            onClick={() => onNavigate('map')}
          />
          <div className="absolute inset-0 pointer-events-none z-30 flex flex-col p-5">
            <h3 className="font-bold text-[14px] text-gray-900 z-10 shrink-0 drop-shadow-sm bg-white/95 w-max px-3 py-1.5 rounded-lg border border-gray-200 backdrop-blur-md shadow-sm group-hover/card:bg-gray-100 group-hover/card:text-gray-900 transition-colors">Priority Map</h3>
          </div>
        </div>
      </Card>

      {/* Top Priority Area */}
      <Card className="p-5 md:p-6 flex flex-col relative overflow-hidden min-h-0">
        <h3 className="font-bold text-[14px] md:text-[15px] text-gray-900 mb-3 md:mb-4 shrink-0">Top Priority Area</h3>
        <div className="flex-1 flex flex-col justify-between overflow-hidden">
          {topArea ? (
            <>
              <div className="flex justify-between items-start mb-4 shrink-0">
                <div>
                  <span className="inline-block px-2 py-1 bg-red-50 text-red-600 text-[10px] font-bold uppercase tracking-wider rounded mb-3 border border-red-100">
                    {topArea.urgency === 'High' ? 'Critical' : topArea.urgency === 'Medium' ? 'Elevated' : 'Monitor'}
                  </span>
                  <h2 className="text-2xl font-bold tracking-tight text-gray-900 leading-tight">{topArea.name}</h2>
                  <p className="text-gray-500 text-sm mt-0.5">{topArea.issue}</p>
                </div>
                <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full transform -rotate-90">
                    <circle cx="40" cy="40" r="36" stroke="#f3f4f6" strokeWidth="5" fill="transparent" />
                    <circle 
                      cx="40" cy="40" r="36" 
                      stroke="#DC2626" 
                      strokeWidth="5" fill="transparent" 
                      strokeDasharray="226.2" strokeDashoffset={226.2 * (1 - topArea.score/100)} 
                      strokeLinecap="round" 
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-bold text-red-600 leading-none tracking-tight">{topArea.score}</span>
                    <span className="text-[8px] text-gray-500 mt-1 font-medium">Priority Score</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 shrink-0">
                <div className="p-3 border border-gray-100 rounded-xl flex items-center gap-2.5 bg-white shadow-sm">
                  <Users className="text-gray-700 shrink-0" size={16} />
                  <div className="flex flex-col min-w-0">
                     <span className="text-sm font-bold text-gray-900 truncate">{topArea.people.toLocaleString()}</span>
                     <span className="text-[9px] text-gray-500 truncate mt-0.5">People Affected</span>
                  </div>
                </div>
                <div className="p-3 border border-gray-100 rounded-xl flex items-center gap-2.5 bg-white shadow-sm">
                  <AlertTriangle className="text-gray-700 shrink-0" size={16} />
                  <div className="flex flex-col min-w-0">
                     <span className={`text-sm font-bold truncate ${topArea.urgency === 'High' ? 'text-red-600' : 'text-gray-900'}`}>{topArea.urgency}</span>
                     <span className="text-[9px] text-gray-500 truncate mt-0.5">Severity</span>
                  </div>
                </div>
                <div className="p-3 border border-gray-100 rounded-xl flex items-center gap-2.5 bg-white shadow-sm">
                  <MapPin className="text-gray-700 shrink-0" size={16} />
                  <div className="flex flex-col min-w-0">
                     <span className="text-sm font-bold text-gray-900 truncate">{topArea.name.split(' ')[0]}</span>
                     <span className="text-[9px] text-gray-500 truncate mt-0.5">Location</span>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 rounded-xl p-4 text-[13px] text-gray-700 font-medium w-full leading-relaxed border border-gray-100 mt-auto shrink-0 flex items-center">
                {topArea.reason || `High severity of ${topArea.issue.toLowerCase()}, large population affected.`}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm font-semibold text-gray-400">Awaiting data processing</div>
          )}
        </div>
      </Card>

      {/* Ranked Areas List */}
      <Card className="p-5 md:p-6 flex flex-col relative overflow-hidden min-h-0">
        <h3 className="font-bold text-[14px] md:text-[15px] text-gray-900 mb-4 md:mb-5 shrink-0 tracking-tight">Top Priority Areas</h3>
        <div className="flex-1 overflow-y-auto border border-gray-100 rounded-2xl divide-y divide-gray-100 w-full scrollbar-hide min-h-0">
          {priorityList.map((area, i) => (
            <div key={i} className="flex items-center justify-between p-4 bg-white hover:bg-gray-50 transition-colors">
              <div className="flex items-center gap-4">
                <div className={`w-4 h-4 rounded-full shadow-sm border border-black/5 ${
                  area.urgency === 'High' ? 'bg-red-600' : area.urgency === 'Medium' ? 'bg-orange-500' : 'bg-green-600'
                }`} />
                <div>
                  <div className="text-[13px] font-bold text-gray-900">{area.name}</div>
                  <div className="text-[11px] text-gray-500 font-medium mt-0.5">{area.issue}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                 <div className="text-[11px] text-gray-500 font-medium">Score</div>
                 <div className={`font-bold text-xs px-2 py-1 rounded bg-gray-50 ${
                   area.urgency === 'High' ? 'text-red-600 bg-red-50' : area.urgency === 'Medium' ? 'text-orange-600 bg-orange-50' : 'text-green-600 bg-green-50'
                 }`}>{area.score}</div>
              </div>
            </div>
          ))}
          {priorityList.length === 0 && <div className="p-8 text-center text-gray-400 font-semibold text-sm">No items in queue</div>}
        </div>
      </Card>

      {/* Recommended Action */}
      <Card className="p-5 md:p-6 flex flex-col relative overflow-hidden min-h-0 justify-between">
        <h3 className="font-bold text-[14px] md:text-[15px] text-gray-900 mb-4 md:mb-5 shrink-0 tracking-tight">Recommended Action</h3>
        
        <div className="bg-gray-50/80 rounded-2xl px-5 md:px-7 py-4 md:py-5 flex flex-col sm:flex-row items-center justify-between mb-4 md:mb-5 border border-gray-100 shrink-0 gap-4">
          <div className="flex items-center gap-4 md:gap-5 self-start">
            <div className="w-12 h-12 md:w-14 md:h-14 bg-white rounded-full flex items-center justify-center shadow-sm border border-gray-100 shrink-0">
              <Users size={20} className="text-gray-700 md:size-[24px]" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Proposed Mission</div>
              <div className="font-bold text-sm md:text-base text-gray-900 tracking-tight leading-tight">Deploy to {topArea?.name || 'Target'}</div>
              <div className="text-[11px] md:text-xs text-gray-500 font-medium mt-0.5">12 Volunteers for Supply Drive</div>
            </div>
          </div>
          <button 
            onClick={() => topArea && volunteers && onAllocate(topArea.name, volunteers.id || '')}
            className="w-full sm:w-auto bg-black text-white px-5 md:px-6 py-2.5 md:py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 hover:bg-gray-800 shadow-lg shadow-black/10 transition-all"
          >
            Allocate Now <ArrowRight size={14} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 shrink-0">
          <div className="border border-gray-100 rounded-xl p-4 flex flex-col justify-center gap-3 bg-white shadow-sm min-h-[80px]">
            <div className="flex items-center gap-2 text-gray-700">
                <Users size={16} />
                <span className="text-[10px] text-gray-500 font-medium">Volunteers</span>
            </div>
            <div className="font-bold text-xl text-gray-900">{volunteers?.available || 0}</div>
          </div>
          <div className="border border-gray-100 rounded-xl p-4 flex flex-col justify-center gap-3 bg-white shadow-sm h-full max-h-[100px]">
            <div className="flex items-center gap-2 text-gray-700">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                <span className="text-[10px] text-gray-500 font-medium">{kits?.name || 'Item'}</span>
            </div>
            <div className="font-bold text-xl text-gray-900">{kits?.available || 0}</div>
          </div>
          <div className="border border-gray-100 rounded-xl p-4 flex flex-col justify-center gap-3 bg-white shadow-sm h-full max-h-[100px]">
            <div className="flex items-center gap-2 text-gray-700">
                <TrendingUp size={16} />
                <span className="text-[10px] text-gray-500 font-medium">Est. Impact</span>
            </div>
            <div className="font-bold text-sm text-gray-900 truncate">High Efficiency</div>
          </div>
        </div>
      </Card>
    </div>
  );
};

// --- Main App Component ---
export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [workflowStep, setWorkflowStep] = useState<WorkflowStep>('ready'); // Default to ready if we have data
  const [areas, setAreas] = useState<Area[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Initial Data Fetch & Listeners
  useEffect(() => {
    // Check for raw data first to decide step
    const rawUnsub = onSnapshot(collection(db, 'areas_raw'), (snap) => {
      if (!snap.empty && workflowStep === 'ready' && areas.length === 0) {
        setWorkflowStep('processing');
      }
    });

    const areasUnsub = onSnapshot(query(collection(db, 'areas'), orderBy('score', 'desc')), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Area));
      setAreas(data);
      if (data.length > 0) setWorkflowStep('ready');
      else if (workflowStep === 'ready') setWorkflowStep('input');
      setIsLoading(false);
    });

    const resUnsub = onSnapshot(collection(db, 'resources'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Resource));
      setResources(data);
      if (snap.empty) seedResources();
    });

    return () => {
      rawUnsub();
      areasUnsub();
      resUnsub();
    };
  }, []);

  const seedResources = async () => {
    const defaults: Partial<Resource>[] = [
      { name: 'Volunteers', type: 'Human Resources', available: 320, status: 'Available' },
      { name: 'Water Kits', type: 'Supplies', available: 1250, status: 'Available' },
      { name: 'Medical Kits', type: 'Supplies', available: 850, status: 'Low Stock' },
      { name: 'Vehicles', type: 'Logistics', available: 24, status: 'Available' }
    ];
    for (const res of defaults) {
      await addDoc(collection(db, 'resources'), res);
    }
  };

  const clearData = async () => {
    if (!confirm("Reset all processed area data and start a new workflow?")) return;
    const batch = writeBatch(db);
    const areaDocs = await getDocs(collection(db, 'areas'));
    areaDocs.forEach(item => batch.delete(item.ref));
    const rawDocs = await getDocs(collection(db, 'areas_raw'));
    rawDocs.forEach(item => batch.delete(item.ref));
    await batch.commit();
    setWorkflowStep('input');
    toast.success("System reset complete");
  };

  const handleAllocate = async (districtName: string, resId: string) => {
    if (!resId) return;
    try {
      const resRef = doc(db, 'resources', resId);
      const res = resources.find(r => r.id === resId);
      if (res && res.available >= 10) {
        await updateDoc(resRef, { 
          available: res.available - 10,
          status: (res.available - 10) < 50 ? 'Low Stock' : 'Available'
        });
        toast.success(`Allocated 10 units to ${districtName}`);
      } else {
        toast.error("Insufficient resources");
      }
    } catch (err) {
      toast.error("Allocation failed");
    }
  };

  if (isLoading) {
    return (
      <div className="h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-indigo-600" size={48} />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden text-text-primary selection:bg-indigo-100">
      <Toaster position="top-right" />
      
      {/* Only show Sidebar if we are in 'ready' mode and NOT on mobile */}
      {workflowStep === 'ready' && (
        <aside className="hidden md:flex w-[88px] shrink-0 bg-white border-r border-gray-200 flex-col py-6 items-center z-50 shadow-[2px_0_10px_-4px_rgba(0,0,0,0.05)]">
          <div className="w-full flex-1 flex flex-col items-center gap-1">
            <div className="mb-6 rounded-xl bg-black w-14 h-14 flex items-center justify-center text-white cursor-pointer shadow-md hover:scale-105 transition-transform" onClick={() => setWorkflowStep('input')}>
               <LayoutDashboard size={24} />
            </div>
            
            <nav className="flex flex-col gap-1 w-full">
              <SidebarItem icon={LayoutDashboard} label="Dashboard" active={currentPage === 'dashboard'} onClick={() => setCurrentPage('dashboard')} />
              <SidebarItem icon={MapIcon} label="Map" active={currentPage === 'map'} onClick={() => setCurrentPage('map')} />
              <SidebarItem icon={Flag} label="Priority" active={currentPage === 'priority'} onClick={() => setCurrentPage('priority')} />
              <SidebarItem icon={Users} label="Resources" active={currentPage === 'resources'} onClick={() => setCurrentPage('resources')} />
            </nav>
          </div>

          <div className="w-full px-2 mt-auto">
             <button onClick={clearData} className="w-full flex flex-col items-center py-4 text-gray-500 hover:text-red-600 transition-all group rounded-xl hover:bg-red-50">
                <RefreshCw size={18} className="mb-1 group-hover:animate-spin-once" />
                <span className="text-[10px] font-bold tracking-tight">Reset</span>
             </button>
          </div>
        </aside>
      )}

      {/* Mobile Bottom Navigation */}
      {workflowStep === 'ready' && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-white border-t border-gray-200 flex items-center justify-around z-50 px-2">
           <button onClick={() => setCurrentPage('dashboard')} className={`flex flex-col items-center gap-1 ${currentPage === 'dashboard' ? 'text-black' : 'text-gray-400'}`}>
              <LayoutDashboard size={20} />
              <span className="text-[10px] font-bold">Dashboard</span>
           </button>
           <button onClick={() => setCurrentPage('map')} className={`flex flex-col items-center gap-1 ${currentPage === 'map' ? 'text-black' : 'text-gray-400'}`}>
              <MapIcon size={20} />
              <span className="text-[10px] font-bold">Map</span>
           </button>
           <button onClick={() => setCurrentPage('priority')} className={`flex flex-col items-center gap-1 ${currentPage === 'priority' ? 'text-black' : 'text-gray-400'}`}>
              <Flag size={20} />
              <span className="text-[10px] font-bold">Priority</span>
           </button>
           <button onClick={() => setCurrentPage('resources')} className={`flex flex-col items-center gap-1 ${currentPage === 'resources' ? 'text-black' : 'text-gray-400'}`}>
              <Users size={20} />
              <span className="text-[10px] font-bold">Resources</span>
           </button>
           <button onClick={clearData} className="flex flex-col items-center gap-1 text-gray-400 hover:text-red-600">
              <RefreshCw size={20} />
              <span className="text-[10px] font-bold">Reset</span>
           </button>
        </nav>
      )}

      {/* Main Content Area */}
      <main className={`flex-1 flex flex-col overflow-hidden ${workflowStep === 'ready' ? 'pb-16 md:pb-0' : ''}`}>
        {/* Only show Header if we are in 'ready' mode */}
        {workflowStep === 'ready' && (
          <header className="h-16 shrink-0 bg-white border-b border-gray-200 px-6 flex items-center justify-between z-20">
             <div className="flex items-center gap-4">
                <h1 className="text-lg font-bold text-gray-900 tracking-tight">System Status Overview</h1>
             </div>
             
             <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                   <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                   <span className="text-[11px] font-bold text-gray-700 uppercase tracking-widest">Active Intelligence</span>
                </div>
             </div>
          </header>
        )}

        {/* Content Body */}
        <div className={`flex-1 overflow-y-auto relative ${workflowStep !== 'ready' ? 'flex items-center justify-center bg-gray-50' : 'bg-gray-50/20'}`}>
           <AnimatePresence mode="wait">
             <motion.div
               key={workflowStep === 'ready' ? currentPage : workflowStep}
               initial={{ opacity: 0, y: 10 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, y: -10 }}
               transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
               className="h-full w-full flex flex-col"
             >
                {workflowStep === 'input' && <InputPage onNext={() => setWorkflowStep('processing')} />}
                {workflowStep === 'processing' && <ProcessingPage onComplete={() => setWorkflowStep('ready')} />}
                {workflowStep === 'ready' && (
                  <>
                    {currentPage === 'dashboard' && <Dashboard areas={areas} resources={resources} onAllocate={handleAllocate} onNavigate={setCurrentPage} />}
                    {currentPage === 'priority' && <PriorityAreasList areas={areas} />}
                    {currentPage === 'resources' && <ResourcesList resources={resources} onUpdate={handleAllocate} />}
                    {currentPage === 'map' && <MapPlaceholder areas={areas} />}
                  </>
                )}
             </motion.div>
           </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

// --- List View Components ---

const PriorityAreasList = ({ areas }: { areas: Area[] }) => {
  const sortedAreas = [...areas].sort((a,b) => b.score - a.score);
  return (
    <div className="min-h-full p-4 md:p-6 w-full flex flex-col">
      <Card className="flex-1 overflow-hidden flex flex-col min-h-[400px]">
        <CardHeader title="Priority Queue" subtitle={`Showing ${areas.length} active zones based on impact score`} action={
          <div className="flex gap-2">
            <button className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50 flex items-center gap-2"><Filter size={14}/> Filter</button>
          </div>
        }/>
        <div className="flex-1 overflow-x-auto w-full scrollbar-hide">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
              <tr>
                <th className="pl-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest w-12 text-center">Rank</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest">Location Focus</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest w-32">Severity</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest min-w-[120px]">Impact</th>
                <th className="pr-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest w-32 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sortedAreas.map((area, i) => (
                <tr key={i} className="hover:bg-gray-50 transition-colors group">
                  <td className="pl-6 py-4 font-mono text-sm font-bold text-gray-400 text-center">{(i+1).toString().padStart(2, '0')}</td>
                  <td className="px-6 py-4">
                    <div className="text-sm font-bold text-gray-900 group-hover:text-black transition-colors">{area.name}</div>
                    <div className="text-xs text-gray-500 font-medium mt-0.5">{area.issue}</div>
                  </td>
                  <td className="px-6 py-4">
                    <Badge variant={area.urgency === 'High' ? 'critical' : area.urgency === 'Medium' ? 'medium' : 'low'}>{area.urgency}</Badge>
                  </td>
                  <td className="px-6 py-4">
                     <span className="text-sm font-semibold text-gray-900">{area.people.toLocaleString()}</span>
                     <span className="text-xs text-gray-500 ml-1">affected</span>
                  </td>
                  <td className="pr-6 py-4 text-right">
                     <span className="inline-flex items-center justify-center px-3 py-1 bg-gray-100 border border-gray-200 rounded-md text-gray-900 font-bold text-sm min-w-[3rem]">
                       {area.score}
                     </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

const ResourcesList = ({ resources, onUpdate }: { resources: Resource[], onUpdate: any }) => (
  <div className="min-h-full p-4 md:p-6 w-full flex flex-col">
    <Card className="flex-1 overflow-hidden flex flex-col min-h-[400px]">
      <CardHeader title="Global Resource Availability" subtitle="Real-time stock of personnel and supplies" />
      <div className="flex-1 overflow-x-auto w-full scrollbar-hide">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
             <tr>
                <th className="pl-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest min-w-[200px]">Asset Name</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest">Category</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest w-40 text-center">Count</th>
                <th className="pr-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-widest w-40">Status</th>
             </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {resources.map((res, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="pl-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-gray-100 rounded-xl text-gray-600 border border-gray-200"><Users size={16} /></div>
                    <div className="text-sm font-bold text-gray-900">{res.name}</div>
                  </div>
                </td>
                <td className="px-6 py-4 text-xs font-semibold text-gray-600">{res.type}</td>
                <td className="px-6 py-4 text-center">
                   <span className="font-mono text-base font-bold text-gray-900">{res.available.toLocaleString()}</span>
                </td>
                <td className="pr-6 py-4">
                   <Badge variant={res.status === 'Available' ? 'neutral' : res.status === 'Low Stock' ? 'medium' : 'critical'}>
                      {res.status}
                   </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  </div>
);

const MapPlaceholder = ({ areas }: { areas: Area[] }) => (
  <div className="h-full p-4 md:p-6 w-full flex flex-col max-w-[1400px] mx-auto">
    <Card className="flex-1 overflow-hidden relative flex p-0 border border-gray-200 rounded-2xl bg-white shadow-xl min-h-[500px]">
       <IncidentMapView areas={areas} showLegend={true} />

       {/* Scale Guide bottom right */}
       <div className="absolute bottom-6 right-6 bg-white/90 backdrop-blur-md px-4 py-3 rounded-xl border border-gray-200 flex flex-col gap-1 z-20 shadow-sm pointer-events-none">
          <div className="flex justify-between w-32 text-[10px] font-mono font-bold text-gray-500 mb-1">
             <span>0</span><span>2.5km</span>
          </div>
          <div className="w-32 h-1.5 bg-gray-200 rounded-full overflow-hidden">
             <div className="w-1/2 h-full bg-black border-r-2 border-white" />
          </div>
       </div>
    </Card>
  </div>
);
