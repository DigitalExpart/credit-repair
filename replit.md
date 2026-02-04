# Credit Repair Pro

## Overview

Credit Repair Pro is a full-stack web application that helps users manage their credit repair journey. The application allows users to track credit scores from all three major bureaus (Experian, Equifax, TransUnion), create and manage disputes with creditors, maintain a task list for credit repair activities, and access educational resources about credit repair.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript
- **Routing**: Wouter (lightweight React router)
- **State Management**: TanStack React Query for server state caching and synchronization
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with custom CSS variables for theming (light/dark mode support)
- **Forms**: React Hook Form with Zod validation
- **Build Tool**: Vite with hot module replacement

### Backend Architecture
- **Runtime**: Node.js with Express.js
- **Language**: TypeScript with ESM modules
- **API Design**: RESTful endpoints defined in `shared/routes.ts` with Zod schemas for request/response validation
- **Authentication**: Replit Auth (OpenID Connect) with Passport.js, session-based authentication stored in PostgreSQL

### Data Storage
- **Database**: PostgreSQL
- **ORM**: Drizzle ORM with type-safe schema definitions
- **Schema Location**: `shared/schema.ts` contains all table definitions
- **Migrations**: Drizzle Kit for database migrations (`db:push` command)

### Key Data Models
- **Users**: Authentication and profile information (managed by Replit Auth)
- **Sessions**: Server-side session storage for authentication
- **Credit Profiles**: User credit scores from three bureaus
- **Disputes**: Credit dispute records with status tracking
- **Tasks**: User task management for credit repair activities
- **Resources**: Educational content about credit repair

### Shared Code Pattern
The `shared/` directory contains code used by both frontend and backend:
- `schema.ts`: Drizzle table definitions and Zod validation schemas
- `routes.ts`: API contract definitions with typed request/response schemas
- `models/auth.ts`: Authentication-related table definitions

### Build Process
- Development: Vite dev server with HMR proxied through Express
- Production: Vite builds static assets to `dist/public`, esbuild bundles server to `dist/index.cjs`
- The build script in `script/build.ts` handles bundling specific dependencies to optimize cold start times

## External Dependencies

### Database
- **PostgreSQL**: Primary database accessed via `DATABASE_URL` environment variable
- **connect-pg-simple**: Session storage in PostgreSQL

### Authentication
- **Replit Auth**: OpenID Connect provider via `openid-client` library
- **Passport.js**: Authentication middleware with session support
- Required environment variables: `ISSUER_URL`, `REPL_ID`, `SESSION_SECRET`

### UI Component Libraries
- **Radix UI**: Accessible, unstyled component primitives
- **shadcn/ui**: Pre-built component designs using Radix primitives
- **Lucide React**: Icon library

### Form & Validation
- **Zod**: Schema validation for both client and server
- **React Hook Form**: Form state management
- **drizzle-zod**: Generates Zod schemas from Drizzle table definitions