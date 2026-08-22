"use client";

import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, AlertTriangle, CheckCircle, Activity, HeartPulse, Camera, FileText, MessageSquare, Send, User, Bot, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ReportData = {
  id: number;
  patient_id: number;
  name: string;
  age: number | null;
  timestamp: string;
  probability: number;
  anemia_detected: boolean;
  trust_score: number;
  quality_usable: boolean;
  quality_issues: string;
  crop_preview: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export default function ReportView() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  // Chat state
  const [chatMessage, setChatMessage] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function fetchReport() {
      try {
        const response = await fetch(`/api/reports/${id}`);
        if (response.status === 401) {
          router.push("/login");
          return;
        }
        if (response.ok) {
          const data = await response.json();
          setReport(data);
        }
      } catch (error) {
        console.error("Failed to fetch report", error);
      } finally {
        setLoading(false);
      }
    }
    if (id) {
      fetchReport();
    }
  }, [id, router]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory, isChatLoading]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim() || isChatLoading) return;
    
    const newMessage = chatMessage;
    setChatMessage("");
    setChatHistory(prev => [...prev, { role: 'user', content: newMessage }]);
    setIsChatLoading(true);
    
    try {
      const res = await fetch(`/api/reports/${id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: newMessage })
      });
      const data = await res.json();
      if (res.ok) {
        setChatHistory(prev => [...prev, { role: 'assistant', content: data.response }]);
      } else {
        setChatHistory(prev => [...prev, { role: 'assistant', content: "Sorry, I couldn't process that right now. Please try again." }]);
      }
    } catch (error) {
      setChatHistory(prev => [...prev, { role: 'assistant', content: "Network error occurred." }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto py-10 flex items-center justify-center h-[50vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="container mx-auto py-20 text-center animate-in fade-in zoom-in-95 duration-500 max-w-md">
        <div className="bg-muted p-6 rounded-full inline-block mb-6">
          <FileText className="h-12 w-12 text-muted-foreground" />
        </div>
        <h2 className="text-3xl font-bold mb-3">Report Not Found</h2>
        <p className="text-muted-foreground mb-8">This screening may have been deleted or never existed.</p>
        <Link href="/">
          <Button size="lg" className="rounded-full shadow-md">Back to Dashboard</Button>
        </Link>
      </div>
    );
  }

  const likelihood = (report.probability * 100).toFixed(1);

  return (
    <div className="container max-w-5xl mx-auto py-10 px-4 sm:px-6 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <Link href="/" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
        </Link>
        <div className="flex gap-3">
          <Link href="/new">
            <Button variant="outline" className="gap-2 rounded-full shadow-sm">
              <Camera className="h-4 w-4" /> New Screening
            </Button>
          </Link>
          <a href={`/api/reports/${id}/download`} download>
            <Button className="gap-2 rounded-full shadow-md bg-primary hover:bg-primary/90 text-primary-foreground transition-all">
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          </a>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <Card className="shadow-lg border-primary/10 overflow-hidden">
            <div className={`h-2 w-full ${report.anemia_detected ? 'bg-destructive' : 'bg-emerald-500'}`}></div>
            <CardHeader className="bg-muted/10 pb-6 border-b border-border/50">
              <div className="flex justify-between items-start">
                <div>
                  <Badge variant="outline" className="mb-3 text-xs tracking-wider bg-background">
                    ID: CS-{report.id.toString().padStart(6, '0')}
                  </Badge>
                  <CardTitle className="text-3xl font-bold text-foreground flex items-center gap-2">
                    Medical Report
                  </CardTitle>
                  <CardDescription className="text-base mt-2">
                    Generated on {new Date(report.timestamp).toLocaleString(undefined, {
                      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
                    })}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-8 pt-8">
              <div className="grid sm:grid-cols-2 gap-6 bg-muted/20 p-6 rounded-2xl border border-border/50">
                <div className="flex items-start gap-4">
                  <div className="bg-background p-3 rounded-xl shadow-sm border border-border/50">
                    <Activity className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-bold tracking-widest uppercase mb-1">Patient</p>
                    <p className="font-bold text-xl">{report.name}</p>
                    <p className="text-sm text-muted-foreground font-medium">Age: {report.age || "Not provided"}</p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="bg-background p-3 rounded-xl shadow-sm border border-border/50">
                    <HeartPulse className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-bold tracking-widest uppercase mb-1">Screening Status</p>
                    {report.anemia_detected ? (
                      <div className="flex items-center text-destructive font-bold text-lg gap-2 mt-0.5">
                        <AlertTriangle className="h-5 w-5" /> Follow-up Recommended
                      </div>
                    ) : (
                      <div className="flex items-center text-emerald-600 dark:text-emerald-500 font-bold text-lg gap-2 mt-0.5">
                        <CheckCircle className="h-5 w-5" /> No Strong Signal
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-6">
                <div className={`p-6 rounded-2xl border relative overflow-hidden ${report.anemia_detected ? 'bg-destructive/5 border-destructive/20 text-destructive' : 'bg-primary/5 border-primary/20 text-primary'}`}>
                  <div className="absolute -right-4 -top-4 opacity-5">
                     <Activity className="w-24 h-24" />
                  </div>
                  <p className="text-sm font-semibold flex items-center gap-1.5 mb-3 opacity-80">
                    Anemia Likelihood
                  </p>
                  <p className="text-4xl font-black">{likelihood}%</p>
                </div>
                
                <div className="bg-muted/30 p-6 rounded-2xl border border-border/50 relative overflow-hidden">
                  <p className="text-sm text-muted-foreground font-semibold mb-3">Model Confidence</p>
                  <div className="flex items-end gap-2">
                    <p className="text-4xl font-black">{report.trust_score}</p>
                    <span className="text-muted-foreground font-medium mb-1">/100</span>
                  </div>
                  <div className="w-full bg-muted mt-4 rounded-full h-2">
                    <div className="bg-primary h-2 rounded-full" style={{ width: `${report.trust_score}%` }}></div>
                  </div>
                </div>

                <div className="bg-muted/30 p-6 rounded-2xl border border-border/50">
                  <p className="text-sm text-muted-foreground font-semibold mb-3">Blood Test</p>
                  <p className="font-bold text-lg leading-tight">
                    {report.anemia_detected ? "Recommended" : "Discuss if concerned"}
                  </p>
                </div>
              </div>

              <div className="bg-primary/5 border border-primary/10 rounded-2xl p-6">
                <p className="font-bold mb-3 text-lg flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" /> Recommended Next Step
                </p>
                <p className="text-foreground/80 leading-relaxed font-medium">
                  {report.anemia_detected 
                    ? "Based on the conjunctiva analysis, signs consistent with anemia were detected. Please arrange a clinical review and confirm with a complete blood count (CBC) test. Do not use this screening to start, stop, or change treatment independently."
                    : "The analysis did not detect strong signals of anemia in the provided image. However, this screening result is an indicator, not a definitive diagnosis. Discuss with a clinician if you are experiencing symptoms like fatigue or weakness."}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="shadow-md border-primary/10 h-full flex flex-col">
            <CardHeader className="bg-muted/10 pb-4 border-b border-border/50">
              <CardTitle className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-primary" /> Analyzed Region
              </CardTitle>
              <CardDescription>Extracted conjunctiva used for ML inference</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6 pt-6 flex-grow flex flex-col">
              {report.crop_preview ? (
                <div className="relative rounded-xl overflow-hidden border border-border/50 shadow-inner group">
                  <img src={report.crop_preview} alt="Conjunctiva Crop" className="w-full h-auto object-cover aspect-[4/3] group-hover:scale-105 transition-transform duration-500" />
                  <div className="absolute inset-0 ring-1 ring-inset ring-black/10 rounded-xl"></div>
                </div>
              ) : (
                <div className="w-full aspect-[4/3] bg-muted/50 rounded-xl flex flex-col items-center justify-center border border-dashed border-border/80">
                  <Camera className="h-8 w-8 text-muted-foreground/50 mb-2" />
                  <p className="text-sm text-muted-foreground font-medium">No preview available</p>
                </div>
              )}
              
              <div className="bg-muted/20 p-5 rounded-xl border border-border/50 mt-auto">
                <p className="text-sm font-semibold mb-3 tracking-wide text-muted-foreground uppercase">Image Quality Assessment</p>
                {report.quality_usable ? (
                  <div className="flex items-start gap-2.5 text-emerald-600 dark:text-emerald-500">
                    <CheckCircle className="h-5 w-5 shrink-0 mt-0.5" />
                    <p className="text-sm font-medium leading-relaxed">Suitable for analysis. The image had sufficient lighting and focus.</p>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 text-destructive">
                    <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                    <p className="text-sm font-medium leading-relaxed">Issues detected: <span className="font-bold">{report.quality_issues}</span>. This may affect the reliability of the result.</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* AI Chatbot Section */}
      <Card className="shadow-lg border-primary/10 overflow-hidden mt-8">
        <CardHeader className="bg-primary/5 pb-4 border-b border-border/50">
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" /> Medical AI Assistant
          </CardTitle>
          <CardDescription>Ask questions about your results, next steps, or dietary advice.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 flex flex-col h-[400px]">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {chatHistory.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground opacity-60">
                <MessageSquare className="h-10 w-10 mb-3" />
                <p>No messages yet.</p>
                <p className="text-sm">Try asking: "What foods are rich in iron?"</p>
              </div>
            ) : (
              chatHistory.map((msg, index) => (
                <div key={index} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'assistant' && (
                    <div className="mt-0.5 bg-primary/10 text-primary p-2 rounded-full h-8 w-8 flex items-center justify-center shrink-0">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div className={`px-4 py-3 rounded-2xl max-w-[85%] text-sm leading-relaxed ${msg.role === 'user' ? 'bg-primary text-primary-foreground rounded-tr-sm' : 'bg-muted/60 text-foreground border border-border/50 rounded-tl-sm'}`}>
                    {msg.content.split('\n').map((line, i) => (
                      <span key={i}>
                        {line}
                        <br />
                      </span>
                    ))}
                  </div>
                  {msg.role === 'user' && (
                    <div className="mt-0.5 bg-muted text-muted-foreground p-2 rounded-full h-8 w-8 flex items-center justify-center shrink-0">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))
            )}
            {isChatLoading && (
              <div className="flex gap-3 justify-start">
                <div className="bg-primary/10 text-primary p-2 rounded-full h-8 w-8 flex items-center justify-center shrink-0">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="px-4 py-3 rounded-2xl bg-muted/60 text-foreground border border-border/50 rounded-tl-sm flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Thinking...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </CardContent>
        <CardFooter className="p-4 bg-muted/20 border-t border-border/50">
          <form onSubmit={handleSendMessage} className="flex w-full gap-2">
            <Input
              placeholder="Type your question here..."
              value={chatMessage}
              onChange={(e) => setChatMessage(e.target.value)}
              disabled={isChatLoading}
              className="flex-1 bg-background"
            />
            <Button type="submit" disabled={isChatLoading || !chatMessage.trim()} className="gap-2 shrink-0 rounded-xl">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}
