; Removing the program also removes its atlant-apply:// links.
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\atlant-apply"
!macroend
