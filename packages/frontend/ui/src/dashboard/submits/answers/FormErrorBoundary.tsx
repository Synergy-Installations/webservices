"use client";

import { Component } from "react";

/**
 * The questionnaire of an old or unusual Anfrage may not fit the form. Then
 * only the form gives way to a message, not the whole page.
 */
export class FormErrorBoundary extends Component<
  {
    fallback: React.ReactNode;
    onError?: () => void;
    children: React.ReactNode;
  },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error("SUBMIT_FORM_FAILED", error);
    this.props.onError?.();
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export default FormErrorBoundary;
