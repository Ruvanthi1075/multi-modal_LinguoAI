/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Volume2,
  Download,
  Mic,
  MicOff,
  FileAudio,
  Upload,
  X,
  Languages, 
  History, 
  Trash2, 
  Copy, 
  Check, 
  ArrowRightLeft,
  Clock,
  ChevronRight,
  Zap,
  ShieldCheck,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { translateText, transcribeAudio, generateSpeech, LANGUAGES } from './services/translationService';

declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface TranslationRecord {
  id: string;
  sourceText: string;
  translatedText: string;
  pronunciation?: string;
  targetLanguage: string;
  timestamp: number;
  type: 'text' | 'audio';
}

const MAX_CHARS = 5000;

export default function App() {
  const [sourceText, setSourceText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('Spanish');
  const [translatedText, setTranslatedText] = useState('');
  const [pronunciation, setPronunciation] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [history, setHistory] = useState<TranslationRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'translate' | 'history'>('translate');
  const [copied, setCopied] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [modalContent, setModalContent] = useState<{ title: string; content: React.ReactNode } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  // Speech Recognition Setup
  const [recognition, setRecognition] = useState<any>(null);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';

      rec.onstart = () => setIsListening(true);
      rec.onend = () => setIsListening(false);
      rec.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        setIsListening(false);
      };
      rec.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setSourceText(prev => prev ? `${prev} ${transcript}` : transcript);
      };

      setRecognition(rec);
    }
  }, []);

  const toggleListening = () => {
    if (!recognition) {
      alert("Speech recognition is not supported in this browser.");
      return;
    }

    if (isListening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  };

  // Load history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem('translation_history');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  // Save history to localStorage
  useEffect(() => {
    localStorage.setItem('translation_history', JSON.stringify(history));
  }, [history]);

  const handleSpeak = async (text: string) => {
    if (!text) return;
    
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      if (audioRef.current.src.startsWith('blob:')) {
        URL.revokeObjectURL(audioRef.current.src);
      }
    }

    setIsSpeaking(true);
    setIsGeneratingAudio(true);
    setError(null);
    try {
      const audioUrl = await generateSpeech(text);
      setIsGeneratingAudio(false);
      if (audioUrl) {
        const audio = new Audio(audioUrl);
        audioRef.current = audio;
        audio.play();
        audio.onended = () => {
          setIsSpeaking(false);
          URL.revokeObjectURL(audioUrl);
        };
        audio.onerror = () => {
          setIsSpeaking(false);
          URL.revokeObjectURL(audioUrl);
          setError("Playback error: Could not play the generated audio.");
        };
      } else {
        setIsSpeaking(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate speech.");
      setIsSpeaking(false);
      setIsGeneratingAudio(false);
    }
  };

  const handleDownloadAudio = async (text: string) => {
    if (!text) return;
    setError(null);
    
    try {
      const audioUrl = await generateSpeech(text);
      if (audioUrl) {
        const a = document.createElement('a');
        a.href = audioUrl;
        a.download = `translation-${Date.now()}.wav`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(audioUrl), 1000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download audio.");
    }
  };

  const isVideoUrl = (url: string) => {
    return url.match(/\.(mp4|webm|ogg)$/i) || url.includes('youtube.com') || url.includes('youtu.be');
  };

  const handleTranslate = async () => {
    if (!sourceText.trim() && !audioFile) return;
    if (sourceText.length > MAX_CHARS) {
      setError(`Text is too long. Maximum ${MAX_CHARS} characters allowed.`);
      return;
    }
    
    setIsLoading(true);
    setError(null);
    try {
      let result = '';
      let pronResult = '';
      let finalSourceText = sourceText;
      let type: 'text' | 'audio' = 'text';

      if (audioFile) {
        type = 'audio';
        const audioResult = await transcribeAudio(audioFile, targetLanguage);
        result = audioResult.translation;
        pronResult = audioResult.pronunciation || '';
        finalSourceText = audioResult.transcript;
        setSourceText(finalSourceText);
      } else {
        const translationResult = await translateText(sourceText, targetLanguage);
        result = translationResult.translation;
        pronResult = translationResult.pronunciation || '';
      }

      setTranslatedText(result);
      setPronunciation(pronResult);

      const newRecord: TranslationRecord = {
        id: crypto.randomUUID(),
        sourceText: finalSourceText,
        translatedText: result,
        pronunciation: pronResult,
        targetLanguage,
        timestamp: Date.now(),
        type
      };
      
      setHistory(prev => [newRecord, ...prev].slice(0, 50));
      setAudioFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        alert("File is too large. Please upload a file smaller than 10MB.");
        return;
      }
      setAudioFile(file);
      setSourceText('');
    }
  };

  const deleteRecord = (id: string) => {
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLoadHistory = (record: TranslationRecord) => {
    setSourceText(record.sourceText);
    setTranslatedText(record.translatedText);
    setPronunciation(record.pronunciation || '');
    setTargetLanguage(record.targetLanguage);
    setActiveTab('translate');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredHistory = history.filter(item => 
    item.sourceText.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.translatedText.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.targetLanguage.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen flex flex-col max-w-4xl mx-auto p-4 md:p-8">
      {/* Header */}
      <header className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-zinc-900 rounded-xl flex items-center justify-center text-white shadow-lg">
            <Languages size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Linguo</h1>
            <p className="text-xs text-zinc-500 font-medium uppercase tracking-wider">AI Multimodal Translator</p>
          </div>
        </div>
        
        <nav className="relative flex bg-zinc-100 p-1 rounded-xl border border-zinc-200">
          {[
            { id: 'translate', label: 'Translate' },
            { id: 'history', label: 'History' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                "relative px-4 py-2 rounded-lg text-sm font-medium transition-colors z-10",
                activeTab === tab.id ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"
              )}
            >
              {tab.label}
              {activeTab === tab.id && (
                <motion.div
                  layoutId="active-tab"
                  className="absolute inset-0 bg-white rounded-lg shadow-sm -z-10"
                  transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                />
              )}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        <AnimatePresence mode="wait">
          {activeTab === 'translate' && (
            <motion.div 
              key="translate"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              {/* Error Banner */}
              <AnimatePresence>
                {error && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="bg-red-50 border border-red-100 rounded-xl p-4 flex items-start gap-3 text-red-600 text-sm"
                  >
                    <Info size={18} className="shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-bold">Translation Error</p>
                      <p>{error}</p>
                    </div>
                    <button onClick={() => setError(null)} className="p-1 hover:bg-red-100 rounded-md transition-colors">
                      <X size={16} />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Translation Interface */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Source Input */}
                <div className={cn(
                  "glass-card rounded-2xl p-6 flex flex-col min-h-[300px] transition-all",
                  sourceText.length > MAX_CHARS ? "border-red-300 ring-2 ring-red-50" : ""
                )}>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-400">Source</span>
                    <div className="flex items-center gap-2">
                      {sourceText && (
                        <button 
                          onClick={() => {
                            setSourceText('');
                            setError(null);
                          }}
                          className="text-[10px] font-bold text-zinc-400 hover:text-zinc-600 flex items-center gap-1"
                        >
                          <X size={12} />
                          Clear
                        </button>
                      )}
                      <span className="text-xs font-medium text-zinc-500">Auto-detect</span>
                    </div>
                  </div>
                  <textarea 
                    value={sourceText}
                    onChange={(e) => {
                      setSourceText(e.target.value);
                      if (audioFile) setAudioFile(null);
                      if (error) setError(null);
                    }}
                    placeholder={audioFile ? "Processing audio file..." : "Type or paste text here..."}
                    className="flex-1 bg-transparent resize-none focus:outline-none text-lg leading-relaxed placeholder:text-zinc-300"
                    disabled={!!audioFile}
                  />

                  {audioFile && (
                    <div className="mb-4 p-3 bg-zinc-100 rounded-xl flex items-center justify-between animate-in fade-in slide-in-from-bottom-2">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center text-white">
                          <FileAudio size={16} />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold truncate max-w-[150px]">{audioFile.name}</span>
                          <span className="text-[10px] text-zinc-500">{(audioFile.size / 1024 / 1024).toFixed(2)} MB</span>
                        </div>
                      </div>
                      <button 
                        onClick={() => setAudioFile(null)}
                        className="p-1 hover:bg-zinc-200 rounded-full transition-colors text-zinc-400"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )}

                  <div className="mt-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={toggleListening}
                        disabled={!!audioFile}
                        className={cn(
                          "p-3 rounded-full transition-all flex items-center justify-center",
                          isListening 
                            ? "bg-red-500 text-white animate-pulse shadow-lg shadow-red-200" 
                            : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 disabled:opacity-50"
                        )}
                        title={isListening ? "Stop listening" : "Start voice input"}
                      >
                        {isListening ? <MicOff size={20} /> : <Mic size={20} />}
                      </button>
                      
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isListening}
                        className="p-3 bg-zinc-100 text-zinc-500 hover:bg-zinc-200 rounded-full transition-all flex items-center justify-center disabled:opacity-50"
                        title="Upload audio file"
                      >
                        <Upload size={20} />
                      </button>
                      <input 
                        type="file" 
                        ref={fileInputRef} 
                        onChange={handleFileChange} 
                        accept="audio/*" 
                        className="hidden" 
                      />
                    </div>
                    <span className={cn(
                      "text-xs font-medium transition-colors",
                      sourceText.length > MAX_CHARS ? "text-red-500 font-bold" : "text-zinc-400"
                    )}>
                      {sourceText.length} / {MAX_CHARS}
                    </span>
                  </div>
                </div>

                {/* Target Output */}
                <div className="glass-card rounded-2xl p-6 flex flex-col min-h-[300px] relative">
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-400">Translation</span>
                    <select 
                      value={targetLanguage}
                      onChange={(e) => setTargetLanguage(e.target.value)}
                      className="text-xs font-bold bg-zinc-100 px-2 py-1 rounded-md border-none focus:ring-0 cursor-pointer"
                    >
                      {LANGUAGES.map(lang => (
                        <option key={lang.code} value={lang.name}>{lang.name}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="flex-1 text-lg leading-relaxed">
                    {isLoading ? (
                      <div className="flex flex-col items-center justify-center h-full gap-3 text-zinc-400">
                        <motion.div 
                          animate={{ rotate: 360 }}
                          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                        >
                          <Languages size={32} />
                        </motion.div>
                        <p className="text-sm font-medium">Translating...</p>
                      </div>
                    ) : translatedText ? (
                      <div className="h-full flex flex-col">
                        <div className="flex-1">
                          <p className="text-zinc-900">{translatedText}</p>
                          {pronunciation && (
                            <div className="mt-2 p-3 bg-zinc-50 rounded-xl border border-zinc-100">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 block mb-1">Pronunciation Guide</span>
                              <p className="text-sm font-medium text-zinc-600 italic">{pronunciation}</p>
                            </div>
                          )}
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                          <button 
                            onClick={() => copyToClipboard(translatedText)}
                            className="p-2 hover:bg-zinc-100 rounded-lg transition-colors text-zinc-500"
                            title="Copy to clipboard"
                          >
                            {copied ? <Check size={18} className="text-emerald-500" /> : <Copy size={18} />}
                          </button>
                          <button 
                            onClick={() => handleSpeak(translatedText)}
                            disabled={isGeneratingAudio}
                            className={cn(
                              "p-2 hover:bg-zinc-100 rounded-lg transition-colors flex items-center gap-2",
                              isSpeaking ? "text-zinc-900 animate-pulse" : "text-zinc-500",
                              isGeneratingAudio && "opacity-50 cursor-wait"
                            )}
                            title="Listen"
                          >
                            {isGeneratingAudio ? (
                              <motion.div 
                                animate={{ rotate: 360 }}
                                transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                              >
                                <Languages size={18} />
                              </motion.div>
                            ) : (
                              <Volume2 size={18} />
                            )}
                          </button>
                          <button 
                            onClick={() => handleDownloadAudio(translatedText)}
                            className="p-2 hover:bg-zinc-100 rounded-lg transition-colors text-zinc-500"
                            title="Download Audio"
                          >
                            <Download size={18} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex items-center justify-center text-zinc-300 italic">
                        Translation will appear here...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="flex flex-col items-center gap-4">
                <button 
                  onClick={handleTranslate}
                  disabled={isLoading || (!sourceText.trim() && !audioFile) || sourceText.length > MAX_CHARS}
                  className="bg-zinc-900 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-3 shadow-xl hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95"
                >
                  {isLoading ? (
                    <motion.div 
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                    >
                      <Languages size={20} />
                    </motion.div>
                  ) : (
                    <ArrowRightLeft size={20} />
                  )}
                  {audioFile ? "Transcribe & Translate" : "Translate Now"}
                </button>
              </div>
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <History size={20} />
                  Translation History
                </h2>
                <div className="flex items-center gap-2 flex-1 md:max-w-xs">
                  <div className="relative flex-1">
                    <input 
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search history..."
                      className="w-full bg-zinc-100 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-zinc-200 outline-none"
                    />
                    {searchQuery && (
                      <button 
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  {history.length > 0 && (
                    <button 
                      onClick={() => {
                        if (confirm("Are you sure you want to clear all history?")) {
                          setHistory([]);
                        }
                      }}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                      title="Clear All"
                    >
                      <Trash2 size={20} />
                    </button>
                  )}
                </div>
              </div>

              {history.length === 0 ? (
                <div className="glass-card rounded-2xl p-12 text-center text-zinc-400">
                  <Clock size={48} className="mx-auto mb-4 opacity-20" />
                  <p className="font-medium">No history yet</p>
                  <p className="text-sm">Your recent translations will appear here.</p>
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="glass-card rounded-2xl p-12 text-center text-zinc-400">
                  <p className="font-medium">No matches found</p>
                  <p className="text-sm">Try a different search term.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredHistory.map(item => (
                    <HistoryItem 
                      key={item.id} 
                      item={item} 
                      onDelete={deleteRecord}
                      onCopy={copyToClipboard}
                      onSpeak={handleSpeak}
                      onDownload={handleDownloadAudio}
                      onLoad={handleLoadHistory}
                    />
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="mt-12 py-8 border-t border-zinc-100 flex flex-col md:flex-row items-center justify-between gap-4 text-zinc-400 text-sm">
        <p>© 2024 Linguo AI. Powered by Google Gemini.</p>
        <div className="flex items-center gap-6">
          <button 
            onClick={() => setModalContent({
              title: "Privacy Policy",
              content: (
                <div className="space-y-4 text-zinc-600">
                  <p>Your privacy is important to us. Linguo AI processes your data with the following principles:</p>
                  <ul className="list-disc pl-5 space-y-2">
                    <li><strong>Data Processing:</strong> Text and audio data are processed in real-time by Google Gemini AI models. We do not store your source content on our servers permanently.</li>
                    <li><strong>Local Storage:</strong> Your translation history is stored locally on your device using browser LocalStorage. Clearing your history in the app removes it from your device.</li>
                    <li><strong>Third-Party APIs:</strong> We use Google Gemini APIs for translations. Please refer to their privacy policy for how they handle API data.</li>
                    <li><strong>No Tracking:</strong> We do not use cookies for tracking or advertising purposes.</li>
                  </ul>
                </div>
              )
            })}
            className="hover:text-zinc-600 transition-colors"
          >
            Privacy
          </button>
          <button 
            onClick={() => setModalContent({
              title: "Terms of Service",
              content: (
                <div className="space-y-4 text-zinc-600">
                  <p>By using Linguo AI, you agree to the following terms:</p>
                  <ul className="list-disc pl-5 space-y-2">
                    <li><strong>Usage:</strong> This tool is provided for translation and accessibility purposes. Please do not use it for processing sensitive personal identifiable information (PII).</li>
                    <li><strong>Accuracy:</strong> AI translations may not always be 100% accurate. Use the results as a guide and verify critical translations with professional services.</li>
                    <li><strong>API Limits:</strong> Usage is subject to Gemini API rate limits and availability.</li>
                    <li><strong>Modifications:</strong> We reserve the right to modify or discontinue the service at any time.</li>
                  </ul>
                </div>
              )
            })}
            className="hover:text-zinc-600 transition-colors"
          >
            Terms
          </button>
          <button 
            onClick={() => setModalContent({
              title: "Help & Support",
              content: (
                <div className="space-y-4 text-zinc-600">
                  <p>Welcome to Linguo AI! Here is how to use the app:</p>
                  <div className="space-y-2">
                    <h4 className="font-bold text-zinc-900">Text Translation</h4>
                    <p>Powered by Google Gemini. Simply type or paste text into the source box and click "Translate Now".</p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-bold text-zinc-900">Voice Input</h4>
                    <p>Click the microphone icon to speak. Your speech will be transcribed and translated automatically.</p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-bold text-zinc-900">Audio Files</h4>
                    <p>Powered by Google Gemini. Click the upload icon to translate pre-recorded audio files (MP3, WAV, etc.).</p>
                  </div>
                </div>
              )
            })}
            className="hover:text-zinc-600 transition-colors"
          >
            Help
          </button>
        </div>
      </footer>

      <AnimatePresence>
        {modalContent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setModalContent(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-zinc-100 flex items-center justify-between bg-zinc-50">
                <h3 className="text-lg font-bold text-zinc-900">{modalContent.title}</h3>
                <button 
                  onClick={() => setModalContent(null)}
                  className="p-2 hover:bg-zinc-200 rounded-full transition-colors text-zinc-400"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="p-8 max-h-[70vh] overflow-y-auto">
                {modalContent.content}
              </div>
              <div className="p-6 border-t border-zinc-100 flex justify-end bg-zinc-50">
                <button 
                  onClick={() => setModalContent(null)}
                  className="px-6 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function HistoryItem({ 
  item, 
  onDelete,
  onCopy,
  onSpeak,
  onDownload,
  onLoad
}: { 
  item: TranslationRecord; 
  onDelete: (id: string) => void;
  onCopy: (text: string) => void;
  onSpeak: (text: string) => void;
  onDownload: (text: string) => void;
  onLoad: (record: TranslationRecord) => void;
}) {
  return (
    <motion.div 
      layout
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className="glass-card rounded-xl p-4 group hover:border-zinc-300 transition-all"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <div className="flex items-center gap-1">
              {item.type === 'audio' && <Mic size={10} className="text-zinc-400" />}
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">English</span>
            </div>
            <ChevronRight size={10} className="text-zinc-300" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-900">{item.targetLanguage}</span>
            <span className="text-[10px] text-zinc-400 ml-auto">
              {format(item.timestamp, 'MMM d, h:mm a')}
            </span>
          </div>
          <p className="text-sm text-zinc-500 mb-1 line-clamp-2">{item.sourceText}</p>
          <p className="text-sm font-semibold text-zinc-900 line-clamp-3">{item.translatedText}</p>
          {item.pronunciation && (
            <p className="text-xs text-zinc-400 italic mt-1 line-clamp-1">Pronunciation: {item.pronunciation}</p>
          )}
          <div className="mt-2 flex items-center gap-3">
            <span className="text-[10px] font-medium text-zinc-400 bg-zinc-50 px-2 py-0.5 rounded border border-zinc-100">
              {item.sourceText.length} chars
            </span>
            <button 
              onClick={() => onLoad(item)}
              className="text-[10px] font-bold text-zinc-400 hover:text-zinc-900 flex items-center gap-1 transition-colors"
            >
              <Zap size={10} />
              Load into Input
            </button>
          </div>
        </div>
        
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button 
            onClick={() => onSpeak(item.translatedText)}
            className="p-2 hover:bg-zinc-100 rounded-lg text-zinc-400 hover:text-zinc-600"
            title="Listen"
          >
            <Volume2 size={16} />
          </button>
          <button 
            onClick={() => onDownload(item.translatedText)}
            className="p-2 hover:bg-zinc-100 rounded-lg text-zinc-400 hover:text-zinc-600"
            title="Download Audio"
          >
            <Download size={16} />
          </button>
          <button 
            onClick={() => onCopy(item.translatedText)}
            className="p-2 hover:bg-zinc-100 rounded-lg text-zinc-400 hover:text-zinc-600"
            title="Copy"
          >
            <Copy size={16} />
          </button>
          <button 
            onClick={() => onDelete(item.id)}
            className="p-2 hover:bg-red-50 rounded-lg text-zinc-400 hover:text-red-500"
            title="Delete"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
