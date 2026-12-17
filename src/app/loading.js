import CustomLoader from "@/components/common/CustomLoader";

// Route-level fallback shown while a page segment loads during navigation (admin and visitor routes).
export default function Loading() {
  return <CustomLoader variant="page" text="Loading..." />;
}
