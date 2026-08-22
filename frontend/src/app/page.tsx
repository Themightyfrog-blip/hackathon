"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, FileText, LogOut, User, Search, Activity, Users, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Report = {
  name: string;
  age: number;
  timestamp: string;
  anemia_detected: boolean;
  probability: number;
  screening_id: number;
};

export default function Dashboard() {
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    async function checkAuthAndFetchReports() {
      try {
        const authRes = await fetch("/api/auth/me");
        if (!authRes.ok) {
          router.push("/login");
          return;
        }
        const authData = await authRes.json();
        setUsername(authData.username);

        const response = await fetch("/api/reports");
        if (response.ok) {
          const data = await response.json();
          setReports(data);
        }
      } catch (error) {
        console.error("Failed to fetch data", error);
      } finally {
        setLoading(false);
      }
    }
    checkAuthAndFetchReports();
  }, [router]);

  const handleLogout = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
  };

  const filteredReports = useMemo(() => {
    if (!searchQuery) return reports;
    const lowerQuery = searchQuery.toLowerCase();
    return reports.filter(r => 
      r.name.toLowerCase().includes(lowerQuery)
    );
  }, [reports, searchQuery]);

  const totalScreenings = reports.length;
  const flagsDetected = reports.filter(r => r.anemia_detected).length;

  if (loading) {
    return (
      <div className="container mx-auto py-10 flex items-center justify-center h-[50vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-10 px-4 sm:px-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-primary">Dashboard</h1>
          <p className="text-muted-foreground mt-2 text-lg">Manage your private medical data</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-medium bg-muted/50 px-3 py-1.5 rounded-full border border-border">
            <User className="h-4 w-4 text-primary" /> <span className="hidden sm:inline">{username}</span>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout} className="gap-2 rounded-full">
            <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Logout</span>
          </Button>
          <Link href="/new">
            <Button size="sm" className="gap-2 rounded-full shadow-md hover:shadow-lg transition-all">
              <Plus className="h-4 w-4" /> New Screening
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card className="border-primary/10 shadow-sm bg-gradient-to-br from-background to-primary/5">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Screenings</CardTitle>
            <Activity className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{totalScreenings}</div>
            <p className="text-xs text-muted-foreground mt-1">Lifetime records</p>
          </CardContent>
        </Card>
        <Card className="border-primary/10 shadow-sm bg-gradient-to-br from-background to-destructive/5">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Flags Detected</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-destructive">{flagsDetected}</div>
            <p className="text-xs text-muted-foreground mt-1">Follow-ups recommended</p>
          </CardContent>
        </Card>
        <Card className="border-primary/10 shadow-sm bg-gradient-to-br from-background to-secondary">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Active Patients</CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{new Set(reports.map(r => r.name)).size}</div>
            <p className="text-xs text-muted-foreground mt-1">Unique individuals</p>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-lg border-primary/10">
        <CardHeader className="bg-muted/30 pb-4 border-b border-border/50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <CardTitle className="text-xl">Screening History</CardTitle>
            <CardDescription>A complete list of your past screenings.</CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search by patient name..."
              className="w-full pl-9 bg-background focus-visible:ring-primary rounded-full"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {reports.length === 0 ? (
            <div className="py-16 text-center">
              <div className="bg-primary/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                <FileText className="h-8 w-8 text-primary" />
              </div>
              <h3 className="text-lg font-semibold">No screenings yet</h3>
              <p className="text-muted-foreground mt-1 mb-4">Start by taking a new patient screening.</p>
              <Link href="/new">
                <Button>Create First Screening</Button>
              </Link>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              No results found for "{searchQuery}".
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/10">
                  <TableRow>
                    <TableHead className="w-[200px] pl-6">Patient Name</TableHead>
                    <TableHead>Age</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead className="text-right pr-6">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReports.map((report) => (
                    <TableRow key={report.screening_id} className="hover:bg-muted/30 transition-colors group">
                      <TableCell className="font-medium pl-6">{report.name}</TableCell>
                      <TableCell>{report.age || "N/A"}</TableCell>
                      <TableCell className="text-muted-foreground">{new Date(report.timestamp).toLocaleString(undefined, {
                        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                      })}</TableCell>
                      <TableCell>
                        {report.anemia_detected ? (
                          <span className="inline-flex items-center rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive ring-1 ring-inset ring-destructive/20 shadow-sm">
                            <AlertTriangle className="h-3 w-3 mr-1" /> Follow-up
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 ring-1 ring-inset ring-emerald-500/20 shadow-sm">
                            Clear
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right pr-6">
                        <Link href={`/report/${report.screening_id}`}>
                          <Button variant="ghost" size="sm" className="gap-2 group-hover:bg-primary group-hover:text-primary-foreground transition-colors rounded-full">
                            <FileText className="h-4 w-4" /> <span className="hidden sm:inline">View Report</span>
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
