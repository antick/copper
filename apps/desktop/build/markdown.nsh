!macro customInstall
  WriteRegStr SHCTX "Software\Classes\Copper.Markdown" "" "Markdown document"
  WriteRegStr SHCTX "Software\Classes\Copper.Markdown\shell\open\command" "" '"$INSTDIR\Copper.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\.md\OpenWithProgids" "Copper.Markdown" ""
  WriteRegStr SHCTX "Software\Classes\.markdown\OpenWithProgids" "Copper.Markdown" ""
!macroend
!macro customUnInstall
  DeleteRegValue SHCTX "Software\Classes\.md\OpenWithProgids" "Copper.Markdown"
  DeleteRegValue SHCTX "Software\Classes\.markdown\OpenWithProgids" "Copper.Markdown"
  DeleteRegKey SHCTX "Software\Classes\Copper.Markdown"
!macroend
