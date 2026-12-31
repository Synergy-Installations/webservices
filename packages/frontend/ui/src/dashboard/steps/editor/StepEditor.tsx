"use client";

import { Editor, EditorProvider } from "@tiptap/react";
import React from "react";
import { EditorMenuBar } from "./EditorMenuBar";

import { Color } from "@tiptap/extension-color";
import ListItem from "@tiptap/extension-list-item";
import TextStyle from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import Bold from "@tiptap/extension-bold";
import Italic from "@tiptap/extension-italic";
import Highlight from "@tiptap/extension-highlight";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import YouTube from "@tiptap/extension-youtube";
import FontFamily from "@tiptap/extension-font-family";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface StepEditorProps {
  content: any;
  /** Gets the editor as soon as it is ready. */
  onEditor: (editor: Editor) => void;
}

const CustomBold = Bold.extend({
  // Override the renderHTML method
  renderHTML({ mark, HTMLAttributes }) {
    const { style, ...rest } = HTMLAttributes;

    // Merge existing styles with font-weight
    const newStyle = "font-weight: bold;" + (style ? " " + style : "");

    return ["span", { ...rest, style: newStyle.trim() }, 0];
  },
  // Ensure it doesn't exclude other marks
  addOptions() {
    return {
      ...this.parent?.(),
      HTMLAttributes: {},
    };
  },
});

const FontSizeTextStyle = TextStyle.extend({
  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (element) => element.style.fontSize,
        renderHTML: (attributes) => {
          if (!attributes.fontSize) {
            return {};
          }
          return { style: "font-size: " + attributes.fontSize };
        },
      },
    };
  },
});

export const extensions = [
  Color.configure({ types: [TextStyle.name, ListItem.name] }),
  TextStyle.configure(),
  StarterKit.configure({
    bold: false,
    italic: false,
    bulletList: {
      keepMarks: true,
      keepAttributes: false, // TODO : Making this as `false` becase marks are not preserved when I try to preserve attrs, awaiting a bit of help
    },
    orderedList: {
      keepMarks: true,
      keepAttributes: false, // TODO : Making this as `false` becase marks are not preserved when I try to preserve attrs, awaiting a bit of help
    },
  }),
  CustomBold,
  Italic,
  FontSizeTextStyle,
  TextStyle,
  Color,
  FontSizeTextStyle,
  FontFamily,
  Highlight,
  Underline,
  Link.configure({
    openOnClick: false,
    autolink: true,
    defaultProtocol: "https",
  }),
  TextAlign.configure({
    types: ["heading", "paragraph"],
  }),
  Image,
  // youtube-nocookie.com: no YouTube cookies until a video is played.
  YouTube.configure({ nocookie: true }),
];

export const StepEditor = ({ content, onEditor }: StepEditorProps) => {
  const t = useT();
  return (
    <div className="relative border border-gray-200 rounded-lg bg-gray-50 dark:bg-gray-700 dark:border-gray-600">
      {/* <div className="px-4 py-2 bg-white rounded-b-lg dark:bg-gray-800">
        <label htmlFor="wysiwyg-example" className="sr-only">
          Publish post
        </label>
        <div
          id="wysiwyg-example"
          className="block w-full px-0 text-sm text-gray-800 bg-white border-0 dark:bg-gray-800 focus:ring-0 dark:text-white dark:placeholder-gray-400"
        ></div>
      </div> */}
      <EditorProvider
        slotBefore={<EditorMenuBar onEditor={onEditor} />}
        extensions={extensions}
        content={content}
        // editorContainerProps={{
        //   className:
        //     "block w-full px-4 py-2 text-sm text-gray-800 bg-white border-0 dark:bg-gray-800 focus:ring-0 dark:text-white dark:placeholder-gray-400",
        // }}
        editorProps={{
          attributes: {
            class:
              // The website's styles take the room for the bullets away.
              "format max-w-none break-words block relative px-4 py-2 text-sm bg-white border-0 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-cyan-700 rounded-b-lg [&_ul]:!pl-6",
            "aria-label": t("Beschreibung"),
          },
        }}
      ></EditorProvider>
    </div>
  );
};

export default StepEditor;
