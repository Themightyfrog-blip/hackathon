"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Upload, Camera, Loader2, ArrowLeft, RefreshCw, StopCircle } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import Webcam from "react-webcam";

export default function NewScreening() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const webcamRef = useRef<Webcam>(null);
  
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  
  // Camera specific state
  const [isCameraActive, setIsCameraActive] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      try {
        const authRes = await fetch("/api/auth/me");
        if (!authRes.ok) {
          router.push("/login");
          return;
        }
      } catch (error) {
        console.error("Auth check failed", error);
      } finally {
        setAuthChecking(false);
      }
    }
    checkAuth();
  }, [router]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImage(file);
      setPreview(URL.createObjectURL(file));
      setIsCameraActive(false);
    }
  };

  const capturePhoto = useCallback(() => {
    if (webcamRef.current) {
      const imageSrc = webcamRef.current.getScreenshot();
      if (imageSrc) {
        fetch(imageSrc)
          .then(res => res.blob())
          .then(blob => {
            const file = new File([blob], "camera_capture.jpg", { type: "image/jpeg" });
            setImage(file);
            setPreview(URL.createObjectURL(file));
            setIsCameraActive(false);
          });
      }
    }
  }, [webcamRef]);

  const resetImage = () => {
    setImage(null);
    setPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Patient name is required");
      return;
    }
    if (!image) {
      toast.error("Eye photo is required");
      return;
    }
    if (!consent) {
      toast.error("You must agree to share data to proceed");
      return;
    }

    setLoading(true);
    const formData = new FormData();
    formData.append("patient_name", name);
    if (age) formData.append("patient_age", age);
    formData.append("image", image);
    formData.append("input_source", preview?.startsWith("blob:") ? "camera" : "manual upload");
    formData.append("consent", consent.toString());

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Analysis failed");
      }

      toast.success("Screening complete");
      router.push(`/report/${data.screening_id}`);
    } catch (error: any) {
      toast.error(error.message);
      setLoading(false);
    }
  };

  if (authChecking) {
    return <div className="container mx-auto py-10 text-center text-muted-foreground flex items-center justify-center h-[50vh]"><Loader2 className="animate-spin h-8 w-8 text-primary" /></div>;
  }

  return (
    <div className="container max-w-2xl mx-auto py-10 px-4 sm:px-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <Link href="/" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6 transition-colors">
        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
      </Link>

      <Card className="shadow-lg border-primary/10">
        <CardHeader className="bg-muted/30 pb-8 rounded-t-xl border-b border-border/50">
          <CardTitle className="text-3xl font-bold text-primary">New Anemia Screening</CardTitle>
          <CardDescription className="text-base">Enter patient details and upload or capture an eye photo for AI analysis.</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-8 pt-8">
            <div className="grid sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-foreground/80">Patient Name <span className="text-destructive">*</span></Label>
                <Input 
                  id="name" 
                  placeholder="e.g. Jane Doe" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  required 
                  className="bg-background focus-visible:ring-primary"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="age" className="text-foreground/80">Age (Optional)</Label>
                <Input 
                  id="age" 
                  type="number" 
                  placeholder="e.g. 45" 
                  value={age} 
                  onChange={(e) => setAge(e.target.value)} 
                  min="0" max="120"
                  className="bg-background focus-visible:ring-primary"
                />
              </div>
            </div>

            <div className="space-y-3">
              <Label className="text-foreground/80 font-semibold">Eye Photo <span className="text-destructive">*</span></Label>
              
              <Tabs defaultValue="upload" className="w-full">
                <TabsList className="grid w-full grid-cols-2 mb-4 bg-muted/50">
                  <TabsTrigger value="upload" onClick={() => setIsCameraActive(false)} className="data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm">Upload File</TabsTrigger>
                  <TabsTrigger value="camera" onClick={() => setIsCameraActive(true)} className="data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm">Use Camera</TabsTrigger>
                </TabsList>

                {preview && (
                  <div className="border-2 border-primary/20 bg-primary/5 rounded-xl p-4 flex flex-col items-center justify-center relative overflow-hidden group transition-all">
                    <img src={preview} alt="Preview" className="max-h-72 object-contain rounded-lg shadow-sm" />
                    <div className="absolute inset-0 bg-background/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                       <Button type="button" variant="secondary" onClick={resetImage} className="gap-2 shadow-md">
                         <RefreshCw className="h-4 w-4" /> Retake / Change
                       </Button>
                    </div>
                  </div>
                )}

                {!preview && (
                  <>
                    <TabsContent value="upload" className="mt-0">
                      <div 
                        className="border-2 border-dashed border-muted-foreground/30 hover:border-primary/50 hover:bg-primary/5 rounded-xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all min-h-[280px]"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <div className="bg-background p-4 rounded-full shadow-sm mb-4 border border-border/50 text-primary">
                          <Upload className="h-8 w-8" />
                        </div>
                        <p className="text-base font-semibold text-foreground">Click to upload an image</p>
                        <p className="text-sm text-muted-foreground mt-2 text-center max-w-[250px]">Ensure the lower eyelid (conjunctiva) is clearly visible and well-lit.</p>
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          ref={fileInputRef} 
                          onChange={handleImageChange}
                        />
                      </div>
                    </TabsContent>

                    <TabsContent value="camera" className="mt-0">
                      <div className="border-2 border-border/80 bg-black/5 rounded-xl overflow-hidden flex flex-col items-center justify-center relative min-h-[280px]">
                        {isCameraActive ? (
                          <>
                            <Webcam
                              audio={false}
                              ref={webcamRef}
                              screenshotFormat="image/jpeg"
                              onUserMediaError={(err: any) => {
                                console.error("Webcam error:", err);
                                if (err.name === 'NotReadableError') {
                                    toast.error("Camera is already in use by another application.");
                                } else {
                                    toast.error("Could not access camera. It may be blocked or unavailable.");
                                }
                                setIsCameraActive(false);
                              }}
                              className="w-full h-auto max-h-[400px] object-cover bg-black"
                            />
                            <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-4 px-4">
                              <Button type="button" variant="destructive" size="icon" className="rounded-full h-12 w-12 shadow-lg" onClick={() => setIsCameraActive(false)}>
                                <StopCircle className="h-6 w-6" />
                              </Button>
                              <Button type="button" size="lg" className="rounded-full shadow-lg gap-2 px-6" onClick={capturePhoto}>
                                <Camera className="h-5 w-5" /> Capture
                              </Button>
                            </div>
                          </>
                        ) : (
                           <div className="p-10 flex flex-col items-center text-center">
                             <div className="bg-background p-4 rounded-full shadow-sm mb-4 border border-border/50 text-primary">
                               <Camera className="h-8 w-8" />
                             </div>
                             <p className="text-base font-semibold mb-2">Camera is inactive</p>
                             <p className="text-sm text-muted-foreground mb-6 max-w-sm">
                               Click below to start your webcam. If you get an error, your camera might be in use or unavailable.
                             </p>
                             <div className="flex flex-col sm:flex-row gap-3">
                               <Button type="button" onClick={() => setIsCameraActive(true)}>
                                 Start Webcam
                               </Button>
                               <Button type="button" variant="outline" onClick={() => {
                                 if (fileInputRef.current) {
                                   fileInputRef.current.setAttribute("capture", "environment");
                                   fileInputRef.current.click();
                                   // Reset after click so regular upload doesn't force camera
                                   setTimeout(() => {
                                     if (fileInputRef.current) fileInputRef.current.removeAttribute("capture");
                                   }, 1000);
                                 }
                               }}>
                                 Use Native App / Fallback
                               </Button>
                             </div>
                           </div>
                        )}
                      </div>
                    </TabsContent>
                  </>
                )}
              </Tabs>
            </div>

            <div className="flex items-start space-x-3 bg-muted/30 p-5 rounded-xl border border-border/60 shadow-sm">
              <input 
                type="checkbox" 
                id="consent" 
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-5 w-5 rounded border-primary text-primary focus:ring-primary transition-colors cursor-pointer"
              />
              <div className="space-y-1.5">
                <Label htmlFor="consent" className="font-semibold cursor-pointer text-base">Data Privacy Consent</Label>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  I agree to share the uploaded image and patient details with this application for the purpose of medical analysis and secure storage.
                </p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="bg-muted/30 py-6 border-t border-border/50 flex justify-end px-6 rounded-b-xl">
            <Button type="submit" size="lg" disabled={loading || !consent || !image} className="w-full sm:w-auto text-base font-semibold shadow-md">
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Analyzing Image...
                </>
              ) : (
                "Analyze Screening"
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
