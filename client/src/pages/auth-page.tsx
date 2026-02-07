import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Shield, Mail, Lock, User, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";

// Validation schemas
const loginSchema = z.object({
    email: z.string().email("Please enter a valid email"),
    password: z.string().min(6, "Password must be at least 6 characters"),
});

const signupSchema = z.object({
    email: z.string().email("Please enter a valid email"),
    password: z.string().min(6, "Password must be at least 6 characters"),
    firstName: z.string().min(1, "First name is required"),
    lastName: z.string().min(1, "Last name is required"),
});

type LoginFormData = z.infer<typeof loginSchema>;
type SignupFormData = z.infer<typeof signupSchema>;

async function loginUser(data: LoginFormData) {
    const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Login failed");
    }

    return response.json();
}

async function registerUser(data: SignupFormData) {
    const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Registration failed");
    }

    return response.json();
}

export default function AuthPage() {
    const [activeTab, setActiveTab] = useState<"login" | "signup">("login");
    const [, setLocation] = useLocation();
    const { toast } = useToast();

    const loginForm = useForm<LoginFormData>({
        resolver: zodResolver(loginSchema),
        defaultValues: { email: "", password: "" },
    });

    const signupForm = useForm<SignupFormData>({
        resolver: zodResolver(signupSchema),
        defaultValues: { email: "", password: "", firstName: "", lastName: "" },
    });

    const loginMutation = useMutation({
        mutationFn: loginUser,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
            toast({
                title: "Welcome back!",
                description: "You have successfully logged in.",
            });
            setLocation("/");
        },
        onError: (error: Error) => {
            toast({
                title: "Login failed",
                description: error.message,
                variant: "destructive",
            });
        },
    });

    const signupMutation = useMutation({
        mutationFn: registerUser,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
            toast({
                title: "Account created!",
                description: "Welcome to Credit Repair Pro.",
            });
            setLocation("/");
        },
        onError: (error: Error) => {
            toast({
                title: "Registration failed",
                description: error.message,
                variant: "destructive",
            });
        },
    });

    const onLoginSubmit = (data: LoginFormData) => {
        loginMutation.mutate(data);
    };

    const onSignupSubmit = (data: SignupFormData) => {
        signupMutation.mutate(data);
    };

    return (
        <div className="min-h-screen flex">
            {/* Left panel - Auth forms */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-8 bg-background">
                <div className="w-full max-w-md">
                    <div className="flex items-center gap-2 mb-8">
                        <Shield className="h-10 w-10 text-primary" />
                        <span className="text-2xl font-bold">Credit Repair Pro</span>
                    </div>

                    <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "login" | "signup")}>
                        <TabsList className="grid w-full grid-cols-2 mb-6">
                            <TabsTrigger value="login" data-testid="tab-login">Log In</TabsTrigger>
                            <TabsTrigger value="signup" data-testid="tab-signup">Sign Up</TabsTrigger>
                        </TabsList>

                        <TabsContent value="login">
                            <Card className="border-0 shadow-lg">
                                <CardHeader className="space-y-1">
                                    <CardTitle className="text-2xl">Welcome back</CardTitle>
                                    <CardDescription>
                                        Enter your credentials to access your account
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="login-email">Email</Label>
                                            <div className="relative">
                                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                <Input
                                                    id="login-email"
                                                    type="email"
                                                    placeholder="you@example.com"
                                                    className="pl-10"
                                                    data-testid="input-login-email"
                                                    {...loginForm.register("email")}
                                                />
                                            </div>
                                            {loginForm.formState.errors.email && (
                                                <p className="text-sm text-destructive">{loginForm.formState.errors.email.message}</p>
                                            )}
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="login-password">Password</Label>
                                            <div className="relative">
                                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                <Input
                                                    id="login-password"
                                                    type="password"
                                                    placeholder="••••••••"
                                                    className="pl-10"
                                                    data-testid="input-login-password"
                                                    {...loginForm.register("password")}
                                                />
                                            </div>
                                            {loginForm.formState.errors.password && (
                                                <p className="text-sm text-destructive">{loginForm.formState.errors.password.message}</p>
                                            )}
                                        </div>

                                        <Button
                                            type="submit"
                                            className="w-full"
                                            size="lg"
                                            disabled={loginMutation.isPending}
                                            data-testid="button-login-submit"
                                        >
                                            {loginMutation.isPending ? (
                                                <>
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    Signing in...
                                                </>
                                            ) : (
                                                "Sign In"
                                            )}
                                        </Button>
                                    </form>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="signup">
                            <Card className="border-0 shadow-lg">
                                <CardHeader className="space-y-1">
                                    <CardTitle className="text-2xl">Create an account</CardTitle>
                                    <CardDescription>
                                        Start your credit repair journey today
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <form onSubmit={signupForm.handleSubmit(onSignupSubmit)} className="space-y-4">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="signup-firstName">First Name</Label>
                                                <div className="relative">
                                                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                    <Input
                                                        id="signup-firstName"
                                                        placeholder="John"
                                                        className="pl-10"
                                                        data-testid="input-signup-firstname"
                                                        {...signupForm.register("firstName")}
                                                    />
                                                </div>
                                                {signupForm.formState.errors.firstName && (
                                                    <p className="text-sm text-destructive">{signupForm.formState.errors.firstName.message}</p>
                                                )}
                                            </div>

                                            <div className="space-y-2">
                                                <Label htmlFor="signup-lastName">Last Name</Label>
                                                <div className="relative">
                                                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                    <Input
                                                        id="signup-lastName"
                                                        placeholder="Doe"
                                                        className="pl-10"
                                                        data-testid="input-signup-lastname"
                                                        {...signupForm.register("lastName")}
                                                    />
                                                </div>
                                                {signupForm.formState.errors.lastName && (
                                                    <p className="text-sm text-destructive">{signupForm.formState.errors.lastName.message}</p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="signup-email">Email</Label>
                                            <div className="relative">
                                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                <Input
                                                    id="signup-email"
                                                    type="email"
                                                    placeholder="you@example.com"
                                                    className="pl-10"
                                                    data-testid="input-signup-email"
                                                    {...signupForm.register("email")}
                                                />
                                            </div>
                                            {signupForm.formState.errors.email && (
                                                <p className="text-sm text-destructive">{signupForm.formState.errors.email.message}</p>
                                            )}
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="signup-password">Password</Label>
                                            <div className="relative">
                                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                <Input
                                                    id="signup-password"
                                                    type="password"
                                                    placeholder="••••••••"
                                                    className="pl-10"
                                                    data-testid="input-signup-password"
                                                    {...signupForm.register("password")}
                                                />
                                            </div>
                                            {signupForm.formState.errors.password && (
                                                <p className="text-sm text-destructive">{signupForm.formState.errors.password.message}</p>
                                            )}
                                        </div>

                                        <Button
                                            type="submit"
                                            className="w-full"
                                            size="lg"
                                            disabled={signupMutation.isPending}
                                            data-testid="button-signup-submit"
                                        >
                                            {signupMutation.isPending ? (
                                                <>
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    Creating account...
                                                </>
                                            ) : (
                                                "Create Account"
                                            )}
                                        </Button>
                                    </form>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </div>
            </div>

            {/* Right panel - Hero section */}
            <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-primary via-primary/90 to-accent items-center justify-center p-12 relative overflow-hidden">
                {/* Decorative elements */}
                <div className="absolute inset-0 opacity-10">
                    <div className="absolute top-10 left-10 w-72 h-72 bg-white rounded-full blur-3xl" />
                    <div className="absolute bottom-10 right-10 w-96 h-96 bg-white rounded-full blur-3xl" />
                </div>

                <div className="relative z-10 text-white max-w-lg">
                    <div className="flex items-center gap-3 mb-6">
                        <Sparkles className="h-12 w-12" />
                        <h2 className="text-4xl font-bold">Repair Your Credit</h2>
                    </div>

                    <p className="text-xl text-white/90 mb-8">
                        Take control of your financial future. Our platform helps you dispute inaccuracies,
                        track your progress, and improve your credit score.
                    </p>

                    <div className="space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                                ✓
                            </div>
                            <span className="text-lg">Track scores from all 3 bureaus</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                                ✓
                            </div>
                            <span className="text-lg">AI-powered dispute assistance</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                                ✓
                            </div>
                            <span className="text-lg">Personalized action plans</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
