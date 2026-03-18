/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useCallback } from 'react';
import { GoogleGenAI } from "@google/genai";
import Papa from 'papaparse';
import { 
  Upload, 
  Download, 
  Search, 
  Trash2, 
  FileText, 
  CheckCircle2, 
  Loader2, 
  AlertCircle,
  Plus,
  Building2,
  User as UserIcon,
  Mail
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Person {
  id: string;
  name: string;
  email: string;
  company?: string;
  ceo?: string;
  status: 'idle' | 'processing' | 'completed' | 'error';
  error?: string;
}

const ai = null; // Initialized inside findCEO for reliability

export default function App() {
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === people.length && people.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(people.map(p => p.id)));
    }
  };

  const processSelected = async () => {
    if (isProcessing || selectedIds.size === 0) return;
    setIsProcessing(true);

    const idsToProcess = Array.from(selectedIds);
    for (const id of idsToProcess) {
      const person = people.find(p => p.id === id);
      if (!person || person.status === 'completed') continue;
      
      setPeople(prev => prev.map(p => p.id === id ? { ...p, status: 'processing' } : p));
      const result = await findCEO(person);
      setPeople(prev => prev.map(p => p.id === id ? result : p));
    }

    setIsProcessing(false);
  };

  const deleteSelected = () => {
    setPeople(prev => prev.filter(p => !selectedIds.has(p.id)));
    setSelectedIds(new Set());
  };

  const extractDomain = (email: string) => {
    const parts = email.split('@');
    if (parts.length === 2) {
      const domain = parts[1];
      // Basic cleanup for common personal domains
      const personalDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com'];
      if (personalDomains.includes(domain.toLowerCase())) return null;
      return domain;
    }
    return null;
  };

  const findCEO = async (person: Person) => {
    const domain = extractDomain(person.email);
    if (!domain) {
      return { ...person, status: 'error' as const, error: 'Personal email domain (e.g. Gmail) - requires a work email' };
    }

    try {
      // Initialize inside the function to ensure the latest API key is used
      const aiInstance = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const response = await aiInstance.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: `Find the current CEO of the company associated with the domain "${domain}". If possible, also provide the company name. Return the result in JSON format with keys "ceoName" and "companyName". If you cannot find the CEO, return "Unknown" for the ceoName.`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
        },
      });

      if (!response.text) {
        return { ...person, status: 'error' as const, error: 'No response from AI service' };
      }

      let result;
      try {
        result = JSON.parse(response.text);
      } catch (e) {
        return { ...person, status: 'error' as const, error: 'Failed to parse AI response' };
      }

      if (!result.ceoName || result.ceoName === 'Unknown') {
        return { ...person, status: 'error' as const, error: `Could not find CEO for ${domain}` };
      }

      return {
        ...person,
        ceo: result.ceoName,
        company: result.companyName || domain,
        status: 'completed' as const
      };
    } catch (error: any) {
      console.error('Error finding CEO:', error);
      let errorMessage = 'Failed to find CEO';
      
      // Handle specific RPC/XHR errors
      if (error.message?.includes('Rpc failed') || error.message?.includes('xhr error')) {
        errorMessage = 'AI Service temporarily unavailable - please retry in a moment';
      } else if (error.message?.includes('quota')) {
        errorMessage = 'API Quota exceeded - please try again later';
      } else if (error.message?.includes('network')) {
        errorMessage = 'Network error - check your connection';
      } else if (error.message) {
        errorMessage = `Error: ${error.message.substring(0, 50)}...`;
      }
      
      return { ...person, status: 'error' as const, error: errorMessage };
    }
  };

  const processAll = async () => {
    if (isProcessing) return;
    setIsProcessing(true);

    const updatedPeople = [...people];
    for (let i = 0; i < updatedPeople.length; i++) {
      if (updatedPeople[i].status === 'completed') continue;
      
      setPeople(prev => prev.map((p, idx) => idx === i ? { ...p, status: 'processing' } : p));
      const result = await findCEO(updatedPeople[i]);
      setPeople(prev => prev.map((p, idx) => idx === i ? result : p));
    }

    setIsProcessing(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      
      if (file.name.endsWith('.csv')) {
        Papa.parse(content, {
          header: true,
          complete: (results) => {
            const newPeople: Person[] = results.data
              .filter((row: any) => row.email || row.Email)
              .map((row: any) => ({
                id: Math.random().toString(36).substr(2, 9),
                name: row.name || row.Name || row.full_name || 'Unknown',
                email: row.email || row.Email,
                status: 'idle' as const
              }));
            setPeople(prev => [...prev, ...newPeople]);
          }
        });
      } else {
        // Simple regex for emails in text files
        const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/gi;
        const emails = content.match(emailRegex) || [];
        const newPeople: Person[] = emails.map(email => ({
          id: Math.random().toString(36).substr(2, 9),
          name: 'Extracted',
          email: email,
          status: 'idle' as const
        }));
        setPeople(prev => [...prev, ...newPeople]);
      }
    };
    reader.readAsText(file);
  };

  const addManual = () => {
    const newPerson: Person = {
      id: Math.random().toString(36).substr(2, 9),
      name: '',
      email: '',
      status: 'idle'
    };
    setPeople(prev => [...prev, newPerson]);
  };

  const updatePerson = (id: string, field: keyof Person, value: string) => {
    setPeople(prev => prev.map(p => p.id === id ? { ...p, [field]: value, status: 'idle' } : p));
  };

  const removePerson = (id: string) => {
    setPeople(prev => prev.filter(p => p.id !== id));
  };

  const downloadCSV = () => {
    const data = people.map(p => ({
      Name: p.name,
      Email: p.email,
      Company: p.company || '',
      CEO: p.ceo || ''
    }));
    const csv = Papa.unparse(data);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'ceo_results.csv';
    link.click();
  };

  const downloadTXT = () => {
    const content = people.map(p => 
      `${p.name}\n${p.email}\n${p.ceo || 'CEO: Unknown'}`
    ).join('\n\n\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'ceo_results.txt';
    link.click();
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] text-[#1a1a1a] font-sans selection:bg-emerald-100">
      {/* Header */}
      <header className="bg-white border-b border-black/5 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center text-white">
              <Search size={18} />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">CEO Finder</h1>
          </div>
          
          <div className="flex items-center gap-3">
            {people.length > 0 && (
              <>
                <button 
                  onClick={downloadCSV}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
                >
                  <Download size={16} />
                  CSV
                </button>
                <button 
                  onClick={downloadTXT}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
                >
                  <FileText size={16} />
                  TXT
                </button>
              </>
            )}
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-2 shadow-sm"
            >
              <Upload size={16} />
              Upload
            </button>
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              className="hidden" 
              accept=".csv,.txt"
            />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        {/* Hero / Empty State */}
        {people.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-600 mb-6">
              <Building2 size={40} />
            </div>
            <h2 className="text-3xl font-bold tracking-tight mb-4">Find the CEO of any company</h2>
            <p className="text-gray-500 max-w-md mb-8">
              Upload a list of work emails or enter them manually. We'll use AI to identify the current CEO for each company.
            </p>
            <div className="flex gap-4">
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-xl font-medium transition-all flex items-center gap-2 shadow-lg shadow-emerald-200"
              >
                <Upload size={20} />
                Upload List
              </button>
              <button 
                onClick={addManual}
                className="bg-white border border-gray-200 hover:border-gray-300 text-gray-700 px-6 py-3 rounded-xl font-medium transition-all flex items-center gap-2"
              >
                <Plus size={20} />
                Add Manually
              </button>
            </div>
            <p className="mt-6 text-xs text-gray-400 uppercase tracking-widest font-semibold">
              Supports CSV & TXT files
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Working List</h2>
                <p className="text-sm text-gray-500">{people.length} entries found</p>
              </div>
              <div className="flex gap-3 items-center">
                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-100 mr-2">
                    <span className="text-xs font-bold text-emerald-700">{selectedIds.size} selected</span>
                    <div className="w-px h-4 bg-emerald-200 mx-1" />
                    <button 
                      onClick={processSelected}
                      disabled={isProcessing}
                      className="text-xs font-bold text-emerald-600 hover:text-emerald-800 uppercase tracking-wider"
                    >
                      Process
                    </button>
                    <button 
                      onClick={deleteSelected}
                      className="text-xs font-bold text-red-600 hover:text-red-800 uppercase tracking-wider"
                    >
                      Delete
                    </button>
                  </div>
                )}
                {people.some(p => p.status === 'error') && (
                  <button 
                    onClick={processAll}
                    disabled={isProcessing}
                    className="px-4 py-2 text-sm font-medium text-red-600 hover:text-red-700 flex items-center gap-2"
                  >
                    <AlertCircle size={16} />
                    Retry Failed
                  </button>
                )}
                <button 
                  onClick={addManual}
                  className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 flex items-center gap-2"
                >
                  <Plus size={16} />
                  Add Row
                </button>
                <button 
                  onClick={processAll}
                  disabled={isProcessing}
                  className={cn(
                    "px-6 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 shadow-md",
                    isProcessing 
                      ? "bg-gray-100 text-gray-400 cursor-not-allowed" 
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  )}
                >
                  {isProcessing ? <Loader2 className="animate-spin" size={16} /> : <Search size={16} />}
                  {isProcessing ? 'Processing...' : 'Find CEOs'}
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50 border-b border-black/5">
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        checked={selectedIds.size === people.length && people.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    </th>
                    <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-wider text-gray-400">Name</th>
                    <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-wider text-gray-400">Work Email</th>
                    <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-wider text-gray-400">Company</th>
                    <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-wider text-gray-400">Current CEO</th>
                    <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-wider text-gray-400 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  <AnimatePresence mode="popLayout">
                    {people.map((person) => (
                      <motion.tr 
                        key={person.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className={cn(
                          "group hover:bg-gray-50/50 transition-colors",
                          selectedIds.has(person.id) && "bg-emerald-50/30"
                        )}
                      >
                        <td className="px-6 py-4">
                          <input 
                            type="checkbox" 
                            checked={selectedIds.has(person.id)}
                            onChange={() => toggleSelect(person.id)}
                            className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 group-hover:bg-emerald-50 group-hover:text-emerald-600 transition-colors">
                              <UserIcon size={14} />
                            </div>
                            <input 
                              type="text" 
                              value={person.name}
                              onChange={(e) => updatePerson(person.id, 'name', e.target.value)}
                              placeholder="Full Name"
                              className="bg-transparent border-none focus:ring-0 p-0 text-sm font-medium w-full placeholder:text-gray-300"
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 text-gray-600">
                            <Mail size={14} className="text-gray-300" />
                            <input 
                              type="email" 
                              value={person.email}
                              onChange={(e) => updatePerson(person.id, 'email', e.target.value)}
                              placeholder="email@company.com"
                              className="bg-transparent border-none focus:ring-0 p-0 text-sm w-full placeholder:text-gray-300"
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-sm text-gray-600 font-medium">
                            {person.company || <span className="text-gray-300 italic">Auto-detected</span>}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-sm font-semibold text-emerald-700">
                            {person.ceo || <span className="text-gray-300 italic">TBD</span>}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-3">
                            {person.status === 'processing' && (
                              <Loader2 className="animate-spin text-emerald-600" size={18} />
                            )}
                            {person.status === 'completed' && (
                              <CheckCircle2 className="text-emerald-600" size={18} />
                            )}
                            {person.status === 'error' && (
                              <div className="flex items-center gap-2">
                                <button 
                                  onClick={() => findCEO(person).then(result => setPeople(prev => prev.map(p => p.id === person.id ? result : p)))}
                                  className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 hover:text-emerald-700 transition-colors"
                                >
                                  Retry
                                </button>
                                <div className="group/error relative">
                                  <AlertCircle className="text-red-500" size={18} />
                                  <div className="absolute right-0 bottom-full mb-2 hidden group-hover/error:block bg-red-600 text-white text-[10px] px-3 py-1.5 rounded-lg shadow-xl whitespace-nowrap z-20">
                                    <div className="flex items-center gap-2">
                                      <AlertCircle size={12} />
                                      {person.error}
                                    </div>
                                    <div className="absolute top-full right-2 w-2 h-2 bg-red-600 rotate-45 -translate-y-1"></div>
                                  </div>
                                </div>
                              </div>
                            )}
                            <button 
                              onClick={() => removePerson(person.id)}
                              className="text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
            
            <div className="flex justify-center pt-4">
              <button 
                onClick={() => setPeople([])}
                className="text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-red-500 transition-colors"
              >
                Clear All Data
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-10 border-t border-black/5 mt-auto">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-gray-400">
            Powered by Gemini 3.1 & Google Search Grounding
          </p>
          <div className="flex gap-6">
            <a href="#" className="text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-gray-900 transition-colors">Documentation</a>
            <a href="#" className="text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-gray-900 transition-colors">Privacy Policy</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
